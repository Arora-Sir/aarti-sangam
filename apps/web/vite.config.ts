import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const worker = "http://localhost:8787";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Aarti Sangam",
        short_name: "Aarti",
        description: "Synchronised aarti lyrics for the whole family, on every device.",
        start_url: "/",
        // NOTE: Fullscreen hides the system bars while a pooja is on. The app shows its own clock, and browsers that refuse fullscreen fall back to standalone.
        display: "standalone",
        display_override: ["fullscreen", "standalone"],
        orientation: "any",
        // NOTE: The dark colours are the launch and splash colours. The page then sets the real theme colour from the chosen theme.
        background_color: "#1b1712",
        theme_color: "#1b1712",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // NOTE: Lyrics and timings are cached for offline reading. Audio is never precached because it is large and gated by room code.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,woff,json,txt}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/ws\//, /^\/media\//],
      },
    }),
  ],
  server: {
    proxy: {
      "/api": worker,
      "/media": worker,
      "/ws": { target: worker.replace("http", "ws"), ws: true },
    },
  },
});
