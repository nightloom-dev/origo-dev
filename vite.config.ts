import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';

/** Vite copies all of `public/`. Only a site built with `--mode recorded` reads the recorded answers of a node. */
const leaveRecordingOut = (): Plugin => {
  let folder: string;
  return {
    name: 'leave-recording-out',
    apply: (_, { command, mode }) => command === 'build' && mode !== 'recorded',
    configResolved: ({ root, build }) => void (folder = resolve(root, build.outDir, 'recorded')),
    closeBundle: () => rm(folder, { recursive: true, force: true }),
  };
};

// Two pages: the landing at / and the app at /app/. An unknown path is a 404, as on any static server.
export default defineConfig({
  appType: 'mpa',
  plugins: [react(), leaveRecordingOut()],
  worker: { format: 'es' },
  build: { rolldownOptions: { input: ['index.html', 'app/index.html'] } },
});
