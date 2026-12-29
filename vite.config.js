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
    rolldownOptions: {
      output: {
        codeSplitting: {
          minSize: 20000,
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](?:react|react-dom|react-router|react-router-dom|react-redux|@reduxjs|redux|immer|scheduler)/,
              priority: 30,
            },
            {
              name: 'vendor-mui',
              test: /node_modules[\\/](?:@mui|@emotion|tss-react|stylis|@popperjs)/,
              priority: 25,
            },
            {
              name: 'vendor-maplibre',
              test: /node_modules[\\/](?:maplibre-gl|maplibre-google-maps|pmtiles)/,
              priority: 20,
            },
          ],
        },
      },
    },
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
          'assets/vendor-react-*.js',
          'assets/vendor-mui-*.js',
          '**/*.{css,woff,woff2,mp3}',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.pathname.includes('/assets/') && /\.(?:js|css)$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'ciel-app-chunks-v1',
              expiration: {
                maxEntries: 80,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.includes('/vehicles/') && /\.webp$/i.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'ciel-vehicles-v1',
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
            },
          },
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
