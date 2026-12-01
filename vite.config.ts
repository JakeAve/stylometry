import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, lazyPlugins, type Plugin } from "vite-plus";

// Serves .claude/plans/dev-fixtures/projects/*.json from the main checkout (untracked, so worktrees
// find it through the shared git dir) for src/lib/devFixtures.ts.
const fixturesPlugin = (): Plugin => ({
  name: "dev-fixtures",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/__fixtures__/projects", (_req, res) => {
      const common = execSync("git rev-parse --path-format=absolute --git-common-dir")
        .toString()
        .trim();
      const dir = resolve(dirname(common), ".claude/plans/dev-fixtures/projects");
      const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
      res.setHeader("content-type", "application/json");
      res.end(`[${files.map((f) => readFileSync(resolve(dir, f), "utf8")).join(",")}]`);
    });
  },
});

// https://vite.dev/config/
export default defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  base: "./", // project page is served under /stylometry/
  plugins: lazyPlugins(() => [svelte(), fixturesPlugin()]),
});
