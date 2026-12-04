import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { protectionRequested } from "./src/server/protection-options.mjs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const turnstileWidget = new URL("./deploy/private-protection/TurnstileModal.vue", import.meta.url);

function normalizeBasePath(raw) {
  const trimmed = String(raw || "").trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : "/";
}

function includesTurnstile(env) {
  const override = env.VITE_SUBGRAFT_TURNSTILE;
  if (override === "0" || !existsSync(turnstileWidget)) return false;
  return override === "1" || (env.SUBGRAFT_TURNSTILE !== "0" && protectionRequested(env));
}

function optimizeStaticDist() {
  let outDir = "dist";
  return {
    name: "subgraft-optimize-static-dist",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir || "dist");
    },
    closeBundle() {
      // Remove build-time template sources and non-runtime icon docs from static dist output.
      rmSync(path.join(outDir, "defaults"), { recursive: true, force: true });
      for (const doc of ["LUCIDE-LICENSE.txt", "SOURCES.md"]) {
        rmSync(path.join(outDir, "client-icons", doc), { force: true });
      }
      // Minify preset JSON files in dist/ while keeping source public/presets/*.json readable.
      const presetsDir = path.join(outDir, "presets");
      if (existsSync(presetsDir)) {
        for (const file of readdirSync(presetsDir)) {
          if (!file.endsWith(".json")) continue;
          const target = path.join(presetsDir, file);
          const minified = JSON.stringify(JSON.parse(readFileSync(target, "utf8")));
          writeFileSync(target, minified, "utf8");
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["SUBGRAFT_", "TURNSTILE_", "VITE_"]);
  return {
    base: normalizeBasePath(env.VITE_BASE_PATH),
    plugins: [vue(), tailwindcss(), optimizeStaticDist()],
    define: {
      __SUBGRAFT_TURNSTILE__: JSON.stringify(includesTurnstile(env)),
      __SUBGRAFT_VERSION__: JSON.stringify(pkg.version || "0.1.0"),
    },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: {
      host: "127.0.0.1",
      port: 3210,
      strictPort: true,
      proxy: {
        "/api": { target: "http://127.0.0.1:3211", changeOrigin: false },
        "/s/": { target: "http://127.0.0.1:3211", changeOrigin: false },
      },
    },
    build: {
      outDir: "dist",
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("/node_modules/yaml/")) return "yaml";
            if (id.includes("/src/shared/section-sync")) return "section-sync";
            if (
              id.includes("/src/shared/compiler") ||
              id.includes("/src/shared/xray.js")
            ) {
              return "compiler";
            }
          },
        },
      },
    },
  };
});
