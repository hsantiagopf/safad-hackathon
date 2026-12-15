import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { reviewPlugin } from './server/review.js';

const DEV_PORT = 3040;
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/**
 * Solo en desarrollo: mismo rebote que hace el launcher (Program.cs).
 * Spotify vuelve a 127.0.0.1:3040/callback y se redirige a localhost:3040/callback (donde vive el
 * localStorage) conservando code y state.
 */
function spotifyCallbackBounce() {
  return {
    name: 'safad-spotify-callback-bounce',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const host = String(req.headers.host || '').toLowerCase();
        const target = String(req.url || '');
        const isCallback = target === '/callback' || target.startsWith('/callback?');
        const loopback = /^(?:127\.0\.0\.1|\[::1\]):(\d{2,5})$/.exec(host);
        if (isCallback && loopback && /^[\x21-\x7e]+$/.test(target)) {
          res.statusCode = 302;
          // El host de destino es fijo (localhost); solo se conserva el puerto y la ruta+query
          res.setHeader('Location', `http://localhost:${loopback[1]}${target}`);
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('Referrer-Policy', 'no-referrer');
          res.end();
          return;
        }
        next();
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) }, // para la cabecera de los respaldos
  worker: { format: 'es' },
  plugins: [
    process.env.SAFAD_BEDROCK === '1' && reviewPlugin(),
    react(),
    tailwindcss(),
    spotifyCallbackBounce(),
  ],
  server: {
    port: DEV_PORT,
    // Escuchar en la IP de loopback IPv4 para que 127.0.0.1:3040 (redirect URI de Spotify) llegue a Vite;
    // http://localhost:3040 sigue funcionando igual en el navegador.
    host: '127.0.0.1',
    open: false,
  },
});
