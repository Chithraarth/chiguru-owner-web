import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import { VitePWA } from "vite-plugin-pwa";
import type { Plugin } from "vite";

// SEO extras for the static landing page:
// - FAQPage structured data, read from the page's own <details><summary>
//   blocks so it always matches what visitors see;
// - sitemap.xml dated with the build, so search engines see when pages changed.
const SITE = "https://thechiguru.com";
const SITEMAP = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
  { path: "/delete-account", changefreq: "yearly", priority: "0.2" },
];
const plainText = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .trim();
function seo(): Plugin {
  return {
    name: "chiguru-seo",
    apply: "build",
    transformIndexHtml(html) {
      const faq = [...html.matchAll(/<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)]
        .map(([, q, a]) => ({ q: plainText(q), a: plainText(a) }))
        .filter((x) => x.q && x.a);
      if (!faq.length) return html;
      const ld = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map(({ q, a }) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: a },
        })),
      };
      const tag = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
      return html.replace("</head>", `${tag}\n</head>`);
    },
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10);
      const urls = SITEMAP.map(
        (p) =>
          `  <url><loc>${SITE}${p.path}</loc><lastmod>${today}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`,
      ).join("\n");
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      });
    },
  };
}

const rawPort = process.env.PORT;

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH;

if (!basePath) {
  throw new Error(
    "BASE_PATH environment variable is required but was not provided.",
  );
}

// SPA navigation fallback: any hard load/reload of a client route (e.g. /workers)
// must resolve to the app shell, or the service worker serves nothing and the user
// hits the in-app "404 Page Not Found". Derived from base so it works under any prefix.
const baseNoSlash = basePath.replace(/\/$/, "");
const navigateFallback = `${baseNoSlash}/index.html`;
// API requests are built as `${BASE_URL}api/...`, so under a non-root base they are
// `${base}/api/...`. Match that so runtime caching + navigation denylist stay correct
// under any prefix, not just root.
const apiUrlPattern = new RegExp(
  `^${baseNoSlash.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/api/`,
);
// This app's service worker is registered at scope "/", so without this it
// would intercept *any* same-origin navigation — including /manager/, which
// is a separate app (chiguru-manager-web) served by the same nginx — and
// wrongly serve this app's own cached shell instead of letting the request
// reach the network.
const managerUrlPattern = /^\/manager\//;

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    runtimeErrorOverlay(),
    seo(),
    // The site is now only the landing page. selfDestroying ships a service
    // worker that removes the old web app's worker (and its cached shell) from
    // returning visitors' browsers, so they get the landing page, not the app.
    VitePWA({
      selfDestroying: true,
      registerType: "autoUpdate",
      injectRegister: "auto",
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        navigateFallback,
        navigateFallbackDenylist: [apiUrlPattern, managerUrlPattern],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: apiUrlPattern,
            handler: "NetworkFirst",
            options: {
              cacheName: "api-cache",
              networkTimeoutSeconds: 5,
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        name: "Chiguru",
        short_name: "Chiguru",
        description: "Offline-first farm management for smallholder farmers",
        theme_color: "#F4B400",
        background_color: "#FFF8E6",
        display: "standalone",
        orientation: "portrait",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
