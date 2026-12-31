import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import manifest from './manifest.json' with { type: 'json' }

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'extension-files',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(manifest, null, 2) })
        for (const fileName of Object.values(manifest.icons)) {
          this.emitFile({ type: 'asset', fileName, source: readFileSync('public/' + fileName) })
        }
      }
    }
  ],
  build: {
    copyPublicDir: false,
    rollupOptions: {
      input: { popup: 'index.html', background: 'src/background.js' },
      output: {
        entryFileNames: entry => entry.name === 'background' ? manifest.background.service_worker : 'assets/[name]-[hash].js'
      }
    }
  }
})
