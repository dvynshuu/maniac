import { defineConfig, type Plugin } from 'vite';
import fs from 'fs';
import path from 'path';

function versionedServiceWorkerPlugin(): Plugin {
  return {
    name: 'versioned-service-worker',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      const swDistPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(swDistPath)) {
        let swContent = fs.readFileSync(swDistPath, 'utf-8');
        const buildHash = Date.now().toString(36);
        const cacheVersion = `maniac-cache-${buildHash}`;

        // Discover generated hashed assets in dist/assets
        const assetsDir = path.join(distDir, 'assets');
        let assetFiles: string[] = [];
        if (fs.existsSync(assetsDir)) {
          assetFiles = fs.readdirSync(assetsDir).map(file => `/assets/${file}`);
        }

        // Replace cache name
        swContent = swContent.replace(
          /const CACHE_NAME = ['"][^'"]+['"];/,
          `const CACHE_NAME = '${cacheVersion}';`
        );

        // Inject dynamic precache list: strictly shell files and hashed code bundles.
        // Explicitly excludes high-resolution icon variants (icon-1024x1024.png, mstile-*, apple-touch-icon-*,
        // android-chrome-*) to eliminate multi-megabyte payloads on first visit.
        const filteredCodeAssets = assetFiles.filter(f => {
          const isCode = f.endsWith('.js') || f.endsWith('.css');
          const isIcon = /(icon-|android-chrome|apple-touch|mstile|og-image)/i.test(f);
          return isCode && !isIcon;
        });

        const precacheAssets = [
          '/',
          '/index.html',
          '/favicon.svg',
          '/favicon.ico',
          '/site.webmanifest',
          ...filteredCodeAssets
        ];

        swContent = swContent.replace(
          /const PRECACHE_ASSETS = \[[\s\S]*?\];/,
          `const PRECACHE_ASSETS = ${JSON.stringify(precacheAssets, null, 2)};`
        );

        fs.writeFileSync(swDistPath, swContent, 'utf-8');
        console.log(`[SW Plugin] Injected ${assetFiles.length} hashed assets into versioned service worker (${cacheVersion})`);
      }
    }
  };
}

export default defineConfig({
  plugins: [versionedServiceWorkerPlugin()],
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react/') || id.includes('react-dom/') || id.includes('react-router-dom/')) {
              return 'vendor-react';
            }
            if (id.includes('@tiptap') || id.includes('prosemirror')) {
              return 'vendor-editor';
            }
            if (id.includes('@dnd-kit')) {
              return 'vendor-dnd';
            }
            if (id.includes('dexie')) {
              return 'vendor-db';
            }
            if (id.includes('katex')) {
              return 'vendor-katex';
            }
            if (id.includes('mermaid') || id.includes('elkjs') || id.includes('dagre')) {
              return 'vendor-mermaid';
            }
            if (id.includes('cytoscape') || id.includes('react-force-graph-2d') || id.includes('d3')) {
              return 'vendor-graph';
            }
            if (id.includes('prismjs')) {
              return 'vendor-prism';
            }
            if (id.includes('jszip')) {
              return 'vendor-zip';
            }
            if (id.includes('yjs')) {
              return 'vendor-crdt';
            }
            if (id.includes('@vercel/analytics') || id.includes('@vercel/speed-insights')) {
              return 'vendor-telemetry';
            }
          }
          if (id.includes('templatesData')) {
            return 'templatesData';
          }
        }
      }
    }
  }
});
