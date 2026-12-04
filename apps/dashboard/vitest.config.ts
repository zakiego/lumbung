import { defineConfig } from "vitest/config"

// Server tests run in Node against a temp data folder; component tests run in
// jsdom. The app's Vite config isn't merged: its Start and Nitro plugins only
// matter for the real build.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        // Creating a user hashes a password with Better Auth's pure-JS scrypt.
        // That's ~170ms on a laptop, but a shared CI runner busy with the other
        // packages' tests has taken over 5s for a test that makes five users.
        test: { name: "server", environment: "node", include: ["src/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 30_000 },
      },
      {
        extends: true,
        test: { name: "ui", environment: "jsdom", include: ["src/**/*.test.tsx"], setupFiles: ["./src/test/setup.ts"] },
      },
    ],
  },
})
