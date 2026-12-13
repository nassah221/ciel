import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import svgr from 'vite-plugin-svgr';
import { VitePWA } from 'vite-plugin-pwa';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import viteMockTraccar from './scripts/vite-mock-traccar.js';

const mockApi = process.env.VITE_MOCK_API === '1';

export default defineConfig(() => ({
  base: './',
  optimizeDeps: {
    include: ['react/jsx-runtime'],
  },
  server: {
    port: 3000,
    proxy: mockApi
      ? undefined
      : {
          '/api/socket': 'ws://localhost:8082',
          '/api': 'http://localhost:8082',
        },
  },
  // Lets the QA gate smoke-test the real production bundle (not just the dev server)
  // against a live API: `npx vite preview --port 3006`
  preview: {
    port: 3006,
    proxy: mockApi
      ? undefined
      : {
          '/api/socket': 'ws://localhost:8082',
          '/api': 'http://localhost:8082',
        },
  },
  build: {
    outDir: 'build',
    chunkSizeWarningLimit: 1100,
  },
  plugins: [
    ...(mockApi ? [viteMockTraccar()] : []),
    svgr(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png'],
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
        globPatterns: [
          'assets/index-*.js',
          'assets/mui-*.js',
          'assets/preloadImages-*.js',
          'assets/maplibre-gl-worker-*.js',
          'vehicles/*.webp',
          '**/*.{css,woff,woff2,mp3}',
        ],
      },
      manifest: {
        short_name: '${title}',
        name: '${description}',
        theme_color: '#0C1322',
        background_color: '#0C1322',
        icons: [
          {
            src: 'pwa-64x64.png',
            sizes: '64x64',
            type: 'image/png',
          },
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
    viteStaticCopy({
      targets: [
        { src: 'node_modules/@mapbox/mapbox-gl-rtl-text/dist/mapbox-gl-rtl-text.js', dest: '' },
      ],
    }),
  ],
}));
