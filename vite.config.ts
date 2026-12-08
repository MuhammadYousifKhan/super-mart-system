import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // Relative asset paths so the built app also loads from file:// inside Electron.
  base: "./",
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react()],
  build: {
    target: "chrome110", // Electron / modern browsers: no legacy transforms, smaller and faster code
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Heavy libraries load in their own cached chunks instead of one huge file.
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return undefined;
          const p = id.replace(/\\/g, "/");
          if (/\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(p)) return "react";
          if (id.includes("@supabase")) return "supabase";
          if (id.includes("dexie")) return "dexie";
          if (id.includes("@radix-ui")) return "radix";
          if (id.includes("recharts") || id.includes("d3-")) return "charts";
          if (id.includes("xlsx") || id.includes("jspdf") || id.includes("html2canvas")) return "export";
          return undefined;
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
