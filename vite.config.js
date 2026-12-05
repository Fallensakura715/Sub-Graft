import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

function normalizeBasePath(raw) {
  const trimmed = String(raw || "").trim().replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}/` : '/';
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ["VITE_"]);
  return {
    base: normalizeBasePath(env.VITE_BASE_PATH || process.env.VITE_BASE_PATH),
    plugins: [vue(), tailwindcss()],
    define: {
      __SUBGRAFT_TURNSTILE__: JSON.stringify(false),
      __SUBGRAFT_VERSION__: JSON.stringify(pkg.version || "0.2.0"),
    },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    build: {
      outDir: "dist",
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("/node_modules/yaml/")) return "yaml";
            if (
              id.includes("/src/shared/compiler") ||
              id.includes("/src/shared/section-sync") ||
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
