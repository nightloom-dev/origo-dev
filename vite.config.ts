import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Two pages: the landing at / and the app at /app/. An unknown path is a 404, as on any static server.
export default defineConfig({
  appType: 'mpa',
  plugins: [react()],
  worker: { format: 'es' },
  build: { rolldownOptions: { input: ['index.html', 'app/index.html'] } },
});
