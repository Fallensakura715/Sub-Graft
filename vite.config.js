import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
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
});
