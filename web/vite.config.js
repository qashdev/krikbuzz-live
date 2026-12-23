import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const server = process.env.DEV_SERVER || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { allow: ['..'] }, // the scoring rules are shared with the server
    proxy: { '/api': server, '/ws': { target: server, ws: true } },
  },
});
