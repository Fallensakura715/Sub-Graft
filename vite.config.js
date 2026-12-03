import { existsSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { protectionRequested } from "./src/server/protection-options.mjs";

const turnstileWidget = new URL("./deploy/private-protection/TurnstileModal.vue", import.meta.url);

function includesTurnstile(mode) {
  const env = loadEnv(mode, process.cwd(), ["SUBGRAFT_", "TURNSTILE_", "VITE_SUBGRAFT_TURNSTILE"]);
  const override = env.VITE_SUBGRAFT_TURNSTILE;
  if (override === "0" || !existsSync(turnstileWidget)) return false;
  return override === "1" || (env.SUBGRAFT_TURNSTILE !== "0" && protectionRequested(env));
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), tailwindcss()],
  define: {
    __SUBGRAFT_TURNSTILE__: JSON.stringify(includesTurnstile(mode)),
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
}));
