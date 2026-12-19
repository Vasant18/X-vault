import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// Builds the dashboard and the popup into the extension folder. Chrome loads them as plain
// files, so paths are relative and nothing is inlined that the extension CSP would block.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "./",
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: {
    outDir: process.env.XBM_OUT || path.resolve(__dirname, "../extension/ui"),
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { dashboard: path.resolve(__dirname, "dashboard.html"), popup: path.resolve(__dirname, "popup.html") },
      // Fonts keep their plain names: the extension's Settings page (plain HTML) links to them.
      output: { assetFileNames: (asset) => (/\.woff2?$/.test(asset.names?.[0] ?? "") ? "assets/[name][extname]" : "assets/[name]-[hash][extname]") },
    },
  },
});
