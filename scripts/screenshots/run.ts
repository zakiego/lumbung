// screenshots: retakes the dashboard screenshots in the docs.
//
//   node scripts/screenshots/run.ts        (pnpm screenshots)
//
// It boots a brand-new lumbungd and the built dashboard in a temp folder,
// seeds them with a small made-up notes app, and captures every shot in a
// light and a dark theme with the agent-browser CLI. Nothing outside the temp
// folder is read or written, apart from the PNGs in
// apps/site/public/docs/screenshots/.
//
// Settings:
//   SCREENSHOTS_SKIP_BUILD=1   reuse apps/dashboard/.output instead of building
//   SCREENSHOT_SCALE=1         capture at device scale 1 (default 2)
//   SHOTS=connect,bucket       retake only these shots (default all); the seed
//                              and the owner setup still run
//
// Never in a saved frame: the service token, a token or access key secret, an
// invite link or a real hostname. A secret may be on screen while a shot is set
// up. The token-created shot swaps the real token for a made-up one and checks
// the swap before the capture.
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createServer, type AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const engineDir = join(root, "apps/engine")
const dashboardDir = join(root, "apps/dashboard")
const outDir = join(root, "apps/site/public/docs/screenshots")
const SESSION = "lumbung-docs-shots"
const SCALE = process.env.SCREENSHOT_SCALE ?? "2"
const MAX_BYTES = 300 * 1024
const THEMES = ["light", "dark"] as const
const FAKE_TOKEN = "lmb_tokEXAMPLE0000000000_EXAMPLEEXAMPLEEXAMPLEEXAMPLE"

// A 16x16 solid PNG per color, for the avatars in the photos bucket.
const PNG = {
  ana: "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGN4VhFFEmIY1TCqYfhqAAB2jrgQaK5icQAAAABJRU5ErkJggg==",
  ben: "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGOImnaHJMQwqmFUw/DVAAAKUMwQVoNF0gAAAABJRU5ErkJggg==",
  cici: "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGPI21dBEmIY1TCqYfhqAAA+vaQQKgA2aAAAAABJRU5ErkJggg==",
}

// ---------------------------------------------------------------------------
// Cleanup

const cleanups: (() => Promise<void> | void)[] = []
let cleaning: Promise<void> | undefined
function cleanup(): Promise<void> {
  cleaning ??= (async () => {
    for (const fn of cleanups.reverse()) {
      try {
        await fn()
      } catch (e) {
        console.error(`cleanup: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  })()
  return cleaning
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void cleanup().then(() => process.exit(signal === "SIGINT" ? 130 : 143))
  })
}

// The seed and the capture are back-to-back spawnSync calls, so a signal
// handler only runs when the event loop gets a turn. Await this between steps.
// Once cleanup has started it never resolves, so no step runs after the
// browser is closed and process.exit ends the run.
const tick = () =>
  new Promise<void>((r) =>
    setImmediate(() => {
      if (!cleaning) r()
    }),
  )

function log(line: string) {
  console.log(line)
}

/** Runs a command and shows its output only when it fails. */
function run(cmd: string, args: string[], opts: { cwd?: string; env?: Record<string, string> } = {}): string {
  const r = spawnSync(cmd, args, { cwd: opts.cwd ?? root, env: opts.env ?? process.env, encoding: "utf8", maxBuffer: 64 << 20 })
  if (r.status !== 0) throw new Error(`${cmd} ${args[0] ?? ""} failed with ${r.status ?? r.signal}:\n${(r.stdout + r.stderr).slice(-3000)}`)
  return r.stdout
}

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const s = createServer()
    s.on("error", fail)
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo
      s.close(() => done(port))
    })
  })
}

/** Starts a long-running child and registers its stop (SIGTERM, then SIGKILL after 10 s). */
function start(name: string, cmd: string, args: string[], cwd: string, env: Record<string, string>) {
  let out = ""
  const child: ChildProcess = spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] })
  child.stdout!.on("data", (c: Buffer) => (out += c.toString()))
  child.stderr!.on("data", (c: Buffer) => (out += c.toString()))
  cleanups.push(
    () =>
      new Promise<void>((done) => {
        if (child.exitCode !== null || child.signalCode !== null) return done()
        const timer = setTimeout(() => child.kill("SIGKILL"), 10_000)
        child.once("exit", () => {
          clearTimeout(timer)
          done()
        })
        child.kill("SIGTERM")
      }),
  )
  return {
    child,
    async ready(url: string) {
      const deadline = Date.now() + 30_000
      for (;;) {
        if (child.exitCode !== null) throw new Error(`${name} exited with ${child.exitCode}:\n${out.slice(-3000)}`)
        try {
          if ((await fetch(url)).ok) return
        } catch {
          // not listening yet
        }
        if (Date.now() > deadline) throw new Error(`${name} didn't answer ${url} within 30s:\n${out.slice(-3000)}`)
        await new Promise((r) => setTimeout(r, 200))
      }
    },
  }
}

// ---------------------------------------------------------------------------
// agent-browser

function browser(...args: string[]): string {
  return run("agent-browser", ["--session", SESSION, ...args])
}

function shoot(url: string, file: string, theme: string, waitText: string, before?: () => void) {
  try {
    // A step before a shot may change the viewport; every shot starts from the default.
    browser("set", "viewport", "1280", "800", SCALE)
    browser("open", url)
    browser("storage", "local", "set", "lumbung.theme", theme)
    browser("reload")
    browser("wait", "--text", waitText)
    before?.()
    browser("wait", "500")
    browser("screenshot", join(outDir, `${file}-${theme}.png`))
  } catch (err) {
    // Leave the page behind, outside the temp folder that cleanup removes, so a
    // stuck wait can be read.
    const debug = join(tmpdir(), `lumbung-shots-failed-${file}-${theme}.png`)
    try {
      browser("screenshot", debug)
      log(`failed at ${file}-${theme} on ${browser("eval", "location.href").trim()}, page in ${debug}`)
      // The token dialog's snapshot can hold a real token, so it isn't printed.
      if (file !== "token-created") log(browser("snapshot").slice(0, 3000))
    } catch {
      // The browser is gone too; the original error says why.
    }
    throw err
  }
  log(`shot ${file}-${theme}.png`)
}

// ---------------------------------------------------------------------------
// Shots

// Every shot after the owner setup: name, path under the default workspace,
// text to wait for, and an optional step before the capture.
const shots: [string, string, string, (() => void)?][] = [
  ["overview", "", "analytics"],
  ["data", "/db/app/data?table=users", "ana@example.com"],
  [
    "sql",
    "/db/app/sql",
    "Run",
    () => {
      // The editor is the textarea in <main>: the branch picker in the header
      // keeps a hidden one of its own. The page is server-rendered, so wait
      // for React to own the editor (text typed earlier is wiped when the page
      // hydrates), then check the text stuck before pressing Run.
      const query = "SELECT id, email, name FROM users"
      browser("wait", "--fn", "Object.keys(document.querySelector('main textarea') ?? {}).some((k) => k.startsWith('__reactProps'))")
      browser("fill", "main textarea", query)
      browser("wait", "--fn", `document.querySelector('main textarea')?.value === ${JSON.stringify(query)}`)
      browser("find", "role", "button", "click", "--name", "Run", "--exact")
      browser("wait", "--text", "hana@example.com")
    },
  ],
  // Show the feature branch against main, so the diff reads "Added", as `lumbung branch diff` does.
  ["branches", "/db/app/branches?branch=try-name-index&against=main", "pr-128"],
  ["snapshots", "/db/app/snapshots", "before cleanup"],
  ["bucket", "/buckets/photos", "avatars"],
  ["tokens", "/tokens", "agent-read"],
  // The rows below create things or open dialogs, so they come after the
  // rows whose frames they would change.
  ["connect", "/db/app/connect", "libSQL URL"],
  [
    "token-created",
    "/tokens",
    "agent-read",
    () => {
      browser("find", "role", "button", "click", "--name", "New token", "--exact")
      browser("find", "placeholder", "ci-deploy", "fill", "my-agent")
      // Reaches: the app database, not the whole workspace.
      browser("find", "first", "[role=dialog] [role=combobox]", "click")
      browser("find", "role", "option", "click", "--name", "app", "--exact")
      browser("find", "role", "button", "click", "--name", "Create token", "--exact")
      browser("wait", "--text", "my-agent is ready")
      // Never a real token in a saved frame: swap it for a made-up one, then prove the swap.
      browser("eval", `document.querySelectorAll('[data-agent-hidden] code').forEach((c) => { c.textContent = ${JSON.stringify(FAKE_TOKEN)} })`)
      browser(
        "wait",
        "--fn",
        // The boxes hold the fake token, and no other token text is anywhere on the page.
        `(() => { const c = [...document.querySelectorAll('[data-agent-hidden] code')]; return c.length > 0 && c.every((e) => e.textContent === ${JSON.stringify(FAKE_TOKEN)}) && !/lmb_(?!tokEXAMPLE)\\w+_\\w+/.test(document.body.innerText) })()`,
      )
    },
  ],
  ["workspace-settings", "/settings", "Save limits"],
  [
    "bucket-connect",
    "/buckets/photos/connect",
    "S3 endpoint",
    () => {
      // Every S3 client snippet runs past 800 px, so this frame is taller.
      browser("set", "viewport", "1280", "920", SCALE)
      browser("find", "role", "tab", "click", "--name", "AWS SDK", "--exact")
      browser("wait", "--text", "forcePathStyle")
    },
  ],
]

// SHOTS=a,b retakes only those; `setup` is the owner setup form.
const shotNames = ["setup", ...shots.map((s) => s[0])]
const shotsEnv = process.env.SHOTS?.trim()
const wanted = new Set(shotsEnv ? shotsEnv.split(",").map((s) => s.trim()).filter(Boolean) : shotNames)
const unknown = [...wanted].filter((s) => !shotNames.includes(s))
if (unknown.length > 0) {
  console.error(`unknown shot in SHOTS: ${unknown.join(", ")}. Valid names: ${shotNames.join(", ")}`)
  process.exit(1)
}

// ---------------------------------------------------------------------------

async function main() {
  if (spawnSync("agent-browser", ["--version"]).status !== 0) {
    throw new Error("agent-browser isn't on PATH. Install it, then run pnpm screenshots again.")
  }
  // A run that was killed can leave its browser session open.
  spawnSync("agent-browser", ["--session", SESSION, "close"])

  const T = realpathSync(mkdtempSync(join(tmpdir(), "lumbung-shots-")))
  if (!relative(root, T).startsWith("..")) throw new Error(`temp dir ${T} is inside the repo`)
  cleanups.push(() => rmSync(T, { recursive: true, force: true }))
  log(`temp dir ${T}`)

  // Build.
  run("go", ["build", "-o", join(T, "bin") + "/", "./cmd/lumbungd", "./cmd/lumbung"], { cwd: engineDir })
  log("built lumbungd and lumbung")
  if (process.env.SCREENSHOTS_SKIP_BUILD !== "1") {
    run("pnpm", ["--filter", "@lumbung/client", "build"])
    run("pnpm", ["--filter", "@lumbung/dashboard", "build"])
    log("built the dashboard")
  }

  // Engine, with only the environment it needs.
  const enginePort = await freePort()
  const engineURL = `http://127.0.0.1:${enginePort}`
  const base = { PATH: process.env.PATH ?? "", HOME: T }
  const engine = start("lumbungd", join(T, "bin/lumbungd"), [], T, {
    ...base,
    LUMBUNG_DATA_DIR: join(T, "engine"),
    LUMBUNG_ADDR: `127.0.0.1:${enginePort}`,
    LUMBUNG_MIN_FREE_DISK: "1",
  })
  await engine.ready(`${engineURL}/health`)
  const tokenFile = join(T, "engine/secrets/service-token")
  const serviceToken = readFileSync(tokenFile, "utf8").trim()
  log("engine is up")

  // Dashboard.
  const dashPort = await freePort()
  const dashURL = `http://127.0.0.1:${dashPort}`
  const dashboard = start("dashboard", process.execPath, [join(dashboardDir, ".output/server/index.mjs")], dashboardDir, {
    ...base,
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: String(dashPort),
    LUMBUNG_ENGINE_URL: engineURL,
    LUMBUNG_SERVICE_TOKEN_FILE: tokenFile,
    LUMBUNG_DASHBOARD_URL: dashURL,
    LUMBUNG_DASHBOARD_DATA_DIR: join(T, "dashboard"),
    LUMBUNG_PUBLIC_ENGINE_URL: "https://lumbung.example.com",
  })
  await dashboard.ready(`${dashURL}/app/api/health`)
  log("dashboard is up")

  // Seed through the CLI. Its config goes to T, never the user's folder.
  const cliEnv = { ...base, LUMBUNG_CONFIG: join(T, "cli.json"), LUMBUNG_URL: engineURL, LUMBUNG_TOKEN: serviceToken }
  const cli = (...args: string[]) => run(join(T, "bin/lumbung"), args, { env: cliEnv })
  const sql = (db: string, q: string) => cli("query", "--db", db, q)
  const fails = (db: string, q: string) => spawnSync(join(T, "bin/lumbung"), ["query", "--db", db, q], { env: cliEnv }).status !== 0

  cli("db", "create", "app")
  sql("app", "CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))")
  sql(
    "app",
    `INSERT INTO users (email, name) VALUES ('ana@example.com', 'Ana'), ('ben@example.com', 'Ben'), ('cici@example.com', 'Cici'), ('dewi@example.com', 'Dewi'), ('eko@example.com', 'Eko'), ('fajar@example.com', 'Fajar'), ('gita@example.com', 'Gita'), ('hana@example.com', 'Hana')`,
  )
  sql("app", "CREATE TABLE notes (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))")
  sql(
    "app",
    `INSERT INTO notes (user_id, body) VALUES (1, 'Buy rice and eggs on the way home.'), (1, 'Call the plumber about the kitchen sink.'), (2, 'Draft the team update for Friday.'), (3, 'Book train tickets for the long weekend.'), (4, 'Return the library books.'), (5, 'Water the plants on the balcony.')`,
  )
  sql("app", "CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE)")
  sql("app", "INSERT INTO tags (name) VALUES ('home'), ('work'), ('travel'), ('errands')")
  cli("db", "create", "analytics")
  sql("analytics", "CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')))")
  sql("analytics", "INSERT INTO events (name) VALUES ('signup'), ('login'), ('note_created'), ('note_created'), ('logout')")
  cli("db", "create", "blog")
  await tick()
  for (let i = 0; i < 30; i++) sql("app", i % 3 === 0 ? "SELECT count(*) FROM notes" : "SELECT id, email, name FROM users")
  fails("app", "SELECT * FROM missing_table")
  fails("app", "SELECT * FROM comments")
  await tick()

  cli("branch", "create", "try-name-index", "--db", "app")
  run(join(T, "bin/lumbung"), ["query", "--db", "app", "--branch", "try-name-index", "CREATE INDEX users_name ON users(name)"], { env: cliEnv })
  cli("branch", "create", "pr-128", "--db", "app", "--expires-in-days", "7")
  cli("snapshot", "create", "--db", "app", "--label", "before cleanup")
  const snaps = JSON.parse(cli("snapshot", "list", "--db", "app", "--json")) as { id: string; label: string }[]
  const snap = snaps.find((s) => s.label === "before cleanup")
  if (!snap) throw new Error("the snapshot didn't show up in snapshot list")
  cli("snapshot", "restore", snap.id, "--db", "app", "--into", "before-cleanup")
  const sched = await fetch(`${engineURL}/v1/databases/app/branches/main/snapshot-schedule`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${serviceToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ every_minutes: 360, keep_count: 28, keep_days: 7 }),
  })
  if (!sched.ok) throw new Error(`snapshot schedule: ${sched.status} ${await sched.text()}`)
  await tick()

  cli("bucket", "create", "photos")
  cli("bucket", "create", "exports")
  const files = join(T, "files")
  mkdirSync(files)
  writeFileSync(join(files, "note.txt"), "Pack the blue umbrella.\n")
  writeFileSync(join(files, "users.csv"), "id,email,name\n1,ana@example.com,Ana\n2,ben@example.com,Ben\n")
  cli("object", "put", join(files, "note.txt"), "photos/notes/note.txt")
  for (const [name, b64] of Object.entries(PNG)) {
    writeFileSync(join(files, `${name}.png`), Buffer.from(b64, "base64"))
    cli("object", "put", join(files, `${name}.png`), `photos/avatars/${name}.png`)
  }
  cli("object", "put", join(files, "ana.png"), "photos/cover.png")
  cli("object", "put", join(files, "users.csv"), "exports/users.csv")
  await tick()

  // Token secrets are printed once; they go nowhere.
  cli("token", "create", "--name", "my-app", "--db", "app", "--access", "write")
  cli("token", "create", "--name", "agent-read", "--db", "app", "--access", "read", "--expires-in-days", "30")
  cli("token", "create", "--name", "uploads", "--bucket", "photos", "--access", "write", "--access-key")
  cli("workspace", "create", "staging")
  // Usage reads "3 of 20" only when the workspace has limits of its own.
  cli("workspace", "update", "default", "--max-databases", "20", "--max-buckets", "10", "--max-database-bytes", "1GiB", "--max-object-bytes", "5GiB")
  await tick()
  log("seeded the demo data")

  // Capture.
  mkdirSync(outDir, { recursive: true })
  cleanups.push(() => void spawnSync("agent-browser", ["--session", SESSION, "close"]))
  browser("set", "viewport", "1280", "800", SCALE)

  if (wanted.has("setup")) {
    for (const theme of THEMES) {
      shoot(`${dashURL}/app/setup`, "setup", theme, "Create owner")
      await tick()
    }
  }

  const password = randomBytes(18).toString("base64url")
  browser("open", `${dashURL}/app/setup`)
  browser("wait", "--text", "Create owner")
  const fields = [serviceToken, "Ana Example", "ana@example.com", password]
  fields.forEach((value, i) => browser("find", "nth", String(i), "form input", "fill", value))
  browser("find", "role", "button", "click", "--name", "Create owner")
  browser("wait", "--url", "**/app/w/**")
  log("set up the owner")

  const ws = `${dashURL}/app/w/default`
  for (const [file, path, text, before] of shots) {
    if (!wanted.has(file)) continue
    for (const theme of THEMES) {
      shoot(`${ws}${path}`, file, theme, text, before)
      if (file === "token-created") {
        // Revoke the token the shot made, so the next theme and every later
        // shot see the same three seeded tokens.
        const made = (JSON.parse(cli("token", "list", "--json")) as { id: string; name: string }[]).filter((t) => t.name === "my-agent")
        for (const t of made) cli("token", "revoke", t.id, "-y")
      }
      await tick()
    }
  }

  // Sizes.
  const tooBig: string[] = []
  for (const file of [...wanted].flatMap((f) => THEMES.map((t) => `${f}-${t}.png`))) {
    const size = statSync(join(outDir, file)).size
    log(`${file} ${(size / 1024).toFixed(0)} KB`)
    if (size > MAX_BYTES) tooBig.push(file)
  }
  if (tooBig.length > 0) throw new Error(`over 300 KB: ${tooBig.join(", ")}. Trim the seed, or retake with SCREENSHOT_SCALE=1`)
}

try {
  await main()
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e))
  process.exitCode = 1
} finally {
  await cleanup()
}
