import { defineConfig, loadEnv } from 'vite';

// El navegador solo ve el origen de la PWA (puerto 5174): /oauth y /api se reenvían a NGINX.
// Así no hace falta CORS y un celular en la misma red alcanza la app por la IP de la PC.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const destino = env.APE04_API_URL || 'http://127.0.0.1:8090';
  const proxy = {
    '/oauth': { target: destino, changeOrigin: true },
    '/api': { target: destino, changeOrigin: true }
  };

  return {
    server: { port: 5174, strictPort: true, host: true, proxy },
    preview: { port: 5174, strictPort: true, host: true, proxy },
    build: { target: 'es2020', sourcemap: false },
    test: { environment: 'node', include: ['tests/**/*.test.js'] }
  };
});
