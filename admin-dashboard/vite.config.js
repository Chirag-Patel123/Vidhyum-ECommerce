import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";


// Django API. Change this one line if the backend runs on another port.
const API_TARGET = "http://localhost:8001";

const apiProxy = {
  "/api": { target: API_TARGET, changeOrigin: true },
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // "@/features/users/..." always means "src/features/users/..."
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: { port: 5173, allowedHosts: true, proxy: apiProxy },
  preview: { port: 5173, allowedHosts: true, proxy: apiProxy },
});
