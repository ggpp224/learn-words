import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron/simple'
import fs from 'node:fs'
import path from 'node:path'

function copyKwsWorker() {
  return {
    name: 'copy-kws-worker',
    closeBundle() {
      const src = path.resolve('electron/speech/kws-worker.cjs')
      const destDir = path.resolve('dist-electron')
      const dest = path.join(destDir, 'kws-worker.cjs')
      if (!fs.existsSync(src)) {
        return
      }
      fs.mkdirSync(destDir, { recursive: true })
      fs.copyFileSync(src, dest)
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    electron({
      main: {
        entry: 'electron/main.ts',
        vite: {
          plugins: [copyKwsWorker()],
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['better-sqlite3', 'sherpa-onnx-node', 'sharp'],
            },
          },
        },
      },
      preload: {
        input: 'electron/preload.ts',
        vite: {
          build: {
            outDir: 'dist-electron',
          },
        },
      },
      renderer: {},
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
  },
})
