import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// https://vite.dev/config/
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss()
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@axiom/common": path.resolve(__dirname, "../../packages/common/src/index.ts"),
      "@axiom/ui": path.resolve(__dirname, "../../packages/ui/src/index.ts")
    }
  },
  define: {
    "process.env": {}
  },
  server: {
    port: 7575,
    host: true
  },
  preview: {
    port: 7575,
    host: true
  }
});
