import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'rename-demo-index',
      closeBundle() {
        const from = path.resolve(__dirname, '../docs/demo/demo.html');
        const to = path.resolve(__dirname, '../docs/demo/index.html');
        if (fs.existsSync(from)) {
          fs.renameSync(from, to);
        }
      }
    }
  ],
  base: './',
  build: {
    outDir: '../docs/demo',
    emptyOutDir: true,
    rollupOptions: {
      input: path.resolve(__dirname, 'demo.html')
    }
  }
});
