
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  // Validate the production API URL on Vercel only.
  if (mode === 'production' && process.env.VERCEL === '1') {
    const apiBaseUrl = loadEnv(mode, projectRoot, '').VITE_API_BASE_URL?.trim();

    if (!apiBaseUrl) {
      throw new Error(
        'VITE_API_BASE_URL is required to build the production frontend.',
      );
    }

    let apiUrl: URL;

    try {
      apiUrl = new URL(apiBaseUrl);
    } catch {
      throw new Error(
        'VITE_API_BASE_URL must be an absolute HTTP(S) URL for production builds.',
      );
    }

    if (
      !['http:', 'https:'].includes(apiUrl.protocol) ||
      ['localhost', '127.0.0.1', '::1'].includes(apiUrl.hostname) ||
      apiUrl.hostname.endsWith('.localhost')
    ) {
      throw new Error(
        'VITE_API_BASE_URL must use a non-local HTTP(S) URL for production builds.',
      );
    }
  }

  return {
    root: projectRoot,
    envDir: projectRoot,
    envPrefix: 'VITE_',

    plugins: [
      react(),
      tailwindcss(),

      VitePWA({
        registerType: 'prompt',
        injectRegister: 'auto',

        includeAssets: ['favicon.svg'],

        manifest: {
          id: '/',
          name: 'DreamSpex',
          short_name: 'DreamSpex',
          description:
            'Shop premium eyeglasses, sunglasses and contact lenses at DreamSpex.',
          theme_color: '#173223',
          background_color: '#ffffff',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',

          icons: [
            {
              src: '/icons/dreamspex-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/dreamspex-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/dreamspex-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },

        workbox: {
          // Do not precache files larger than 2 MiB.
         maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,

          globPatterns: [
            '**/*.{js,css,html,ico,svg,png,webp,woff2}',
          ],

          navigateFallback: 'index.html',

          // Cache only public images from the DreamSpex website.
          // No API, authentication, cart or checkout caching.
          runtimeCaching: [
            {
              urlPattern:
                /^https:\/\/www\.dreamspex\.in\/assets\/images\/.*\.(?:png|jpg|jpeg|webp|svg)$/i,

              handler: 'CacheFirst',

              options: {
                cacheName: 'dreamspex-static-images',

                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 7 * 24 * 60 * 60,
                },
              },
            },
          ],
        },
      }),
    ],
  };
});
