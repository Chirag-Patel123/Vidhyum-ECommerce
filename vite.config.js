import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { fileURLToPath } from "url";

// Recreate __dirname for ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react()],
  server: {
        watch: { ignored: ["**/server/**", "**/admin-dashboard/**","**/*.zip"] },
        
    proxy: {
      "/api": {
        target: globalThis.process?.env?.VITE_PROXY_TARGET || "http://localhost:8001",
        changeOrigin: true,
      },
      "/django-api": {
        target: globalThis.process?.env?.VITE_DJANGO_TARGET || "http://localhost:8001",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/django-api/, "/api/v1"),
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
