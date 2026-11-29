import { defineConfig } from "vitest/config"

// Component tests for the landing page's React islands run in jsdom. Plain
// module tests (the changelog check) run in node, since jsdom gives
// import.meta.url an http scheme and they read files next to them. Astro's
// own config isn't merged: none of its integrations matter here.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "components", environment: "jsdom", include: ["src/**/*.test.tsx"], setupFiles: ["./src/test/setup.ts"] },
      },
      { extends: true, test: { name: "lib", environment: "node", include: ["src/**/*.test.ts"] } },
    ],
  },
})
