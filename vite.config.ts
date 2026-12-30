import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const backend = `http://127.0.0.1:${process.env.DNL_PORT ?? 5311}`;

export default defineConfig({
  base: '/',
  plugins: [vue()],
  server: {
    host: '127.0.0.1', port: 5321, strictPort: true,
    proxy: { '/api': { target: backend, changeOrigin: true }, '/media': { target: backend, changeOrigin: true } },
  },
  build: { outDir: 'dist-ui', target: 'es2022', modulePreload: { polyfill: false } },
});
