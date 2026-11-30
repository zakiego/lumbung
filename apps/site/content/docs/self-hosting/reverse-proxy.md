---
title: Reverse proxy and TLS
description: Put Caddy, nginx or a tunnel in front of the engine and the dashboard, and tell them which header carries the client address.
---

The engine speaks plain HTTP and should only listen on `127.0.0.1`. A reverse proxy in front adds TLS and a public name. Tokens travel in the `Authorization` header, so never expose the engine without TLS.

## Set the public address first

Going public has an order, because the dashboard only accepts sign-ins from the address it's told about:

1. Point the DNS name at the server.
2. Set `LUMBUNG_DASHBOARD_URL` and `LUMBUNG_PUBLIC_ENGINE_URL` to the public address and run `docker compose up -d`.
3. Add the proxy ([Caddy](#caddy) or [nginx](#nginx) below).
4. Open `https://<name>/app` and set up the owner there.
5. Set the [client address](#the-client-address) settings.

Under Docker Compose, put the two addresses in an override file next to `compose.yaml`:

```yaml
# compose.override.yaml
services:
  dashboard:
    environment:
      LUMBUNG_DASHBOARD_URL: https://db.example.com
      LUMBUNG_PUBLIC_ENGINE_URL: https://db.example.com
      LUMBUNG_DASHBOARD_EXTRA_ORIGINS: http://localhost:4871
```

The last line keeps the [SSH route](/docs/self-hosting/docker-compose/) to `http://localhost:4871/app` working after the public address is set. `compose.yaml` also reads the two addresses from the shell or from a `.env` file next to it, so you can set them there instead of in an override file.

`LUMBUNG_DASHBOARD_URL` is the address people open, with scheme and port and without `/app`. The dashboard rejects sign-ins and changes sent from any other origin, except the ones in `LUMBUNG_DASHBOARD_EXTRA_ORIGINS` (see [Dashboard](/docs/guides/dashboard/#settings)), and each of those only on its own host. At any other address the dashboard answers `Invalid origin`. `LUMBUNG_PUBLIC_ENGINE_URL` is the engine address the Connect tab shows; without it the shipped Compose file shows `http://localhost:4870`.

## Caddy

Caddy gets and renews certificates on its own. The dashboard lives under `/app`, everything else goes to the engine:

```text
db.example.com {
	reverse_proxy /app* 127.0.0.1:4871
	reverse_proxy 127.0.0.1:4870
}
```

Caddy sends `X-Forwarded-For` and `X-Forwarded-Proto` on its own.

## nginx

```text
server {
    listen 443 ssl;
    server_name db.example.com;
    ssl_certificate     /etc/letsencrypt/live/db.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/db.example.com/privkey.pem;

    client_max_body_size 5g;         # objects, up to LUMBUNG_MAX_OBJECT_BYTES
    proxy_read_timeout 15m;          # long imports and downloads
    proxy_request_buffering off;     # stream uploads instead of buffering them

    location /app {
        proxy_pass http://127.0.0.1:4871;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:4870;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## The client address

Failed logins are rate limited per client address, in the engine and in the dashboard. Behind a proxy, every request seems to come from the proxy, so tell both where the real address is, with the same two settings. Under Docker Compose, add them to the override file next to `compose.yaml`:

```yaml
# compose.override.yaml
services:
  engine:
    environment:
      LUMBUNG_CLIENT_IP_HEADER: X-Forwarded-For
      LUMBUNG_TRUSTED_PROXIES: 172.16.0.0/12
  dashboard:
    environment:
      LUMBUNG_CLIENT_IP_HEADER: X-Forwarded-For
      LUMBUNG_TRUSTED_PROXIES: 172.16.0.0/12
```

For a binary install, put the same variables in the environment of each process, with `LUMBUNG_TRUSTED_PROXIES=127.0.0.1,::1` when the proxy runs on the same machine.

The header is only trusted on connections from `LUMBUNG_TRUSTED_PROXIES`, and an `X-Forwarded-For` list is read from the right, skipping trusted proxies, since clients can put anything at the left end. Behind Cloudflare (a tunnel or the proxy), use `LUMBUNG_CLIENT_IP_HEADER=CF-Connecting-IP`.

Under Docker Compose the proxy's connection arrives from the Docker network, not `127.0.0.1`, so list that network in `LUMBUNG_TRUSTED_PROXIES` (for the default bridge networks, `172.16.0.0/12`).

## A tunnel

A tunnel works like a proxy: send `/app*` to port 4871 and everything else to 4870. Set `LUMBUNG_CLIENT_IP_HEADER` to the header your tunnel sends with the client address (`CF-Connecting-IP` behind Cloudflare). Check your tunnel's upload size limit against `LUMBUNG_MAX_OBJECT_BYTES`, since objects larger than that limit can't pass.

## Paths

Everything the engine serves is under `/v1`, `/libsql`, `/mcp` and `/health`, and everything the dashboard serves is under `/app`. If you route several services under one name, send those prefixes to each.

## Buckets behind a proxy

The [S3 API](/docs/reference/s3-api/) checks signatures over the path and the `Host` header, so the proxy must pass both through unchanged: keep the original `Host`, and don't merge `//` or resolve `.` and `..` in paths. Presigned URLs use the scheme the request arrived with; the engine reads `X-Forwarded-Proto` only from `LUMBUNG_TRUSTED_PROXIES`, so include the proxy's address there when it terminates TLS. Uploads can be large: raise the proxy's body size limit (for example `client_max_body_size` in nginx) to at least `LUMBUNG_MAX_OBJECT_BYTES`, or to the part size your S3 clients use.
