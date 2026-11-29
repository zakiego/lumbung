import { defineConfig } from "vitest/config"

// Component tests for the landing page's React islands run in jsdom. Plain
// module tests (the changelog check) run in node, since jsdom gives
// import.meta.url an http scheme and they read files next to them. Next's own
// config isn't merged: none of its plugins matter here.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "components", environment: "jsdom", include: ["components/**/*.test.tsx"], setupFiles: ["./test/setup.ts"] },
      },
      { extends: true, test: { name: "lib", environment: "node", include: ["lib/**/*.test.ts"] } },
    ],
  },
})
