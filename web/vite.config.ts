import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  base: command === 'build' ? '/portal-assets/' : '/',
  server: {
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:19014' },
  },
}));
