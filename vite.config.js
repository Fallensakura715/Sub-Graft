import { existsSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

const turnstileWidget = new URL("./deploy/private-protection/TurnstileModal.vue", import.meta.url);

export default defineConfig(({ mode }) => ({
  plugins: [vue(), tailwindcss()],
  define: {
    __SUBGRAFT_TURNSTILE__: JSON.stringify(
      existsSync(turnstileWidget) && loadEnv(mode, process.cwd()).VITE_SUBGRAFT_TURNSTILE !== "0",
    ),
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
  },
}));
