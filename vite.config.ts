/// <reference types="vitest/config" />
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

/**
 * Dev-only, read-only fallback: when public/data or public/pdf do not exist yet,
 * serve them from directories given by SKD_DATA_DIR / SKD_PDF_DIR, e.g.
 *   SKD_DATA_DIR=E:/cpns/sources/bank SKD_PDF_DIR=E:/cpns/sources/pdf npm run dev
 * Files in public/ always win.
 */
function externalDataDirs(): Plugin {
  const mounts: [string, string | undefined][] = [
    ['/data/', process.env.SKD_DATA_DIR],
    ['/pdf/', process.env.SKD_PDF_DIR],
  ]
  return {
    name: 'skd-external-data',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = decodeURIComponent((req.url ?? '').split('?')[0])
        for (const [prefix, dir] of mounts) {
          if (!dir || !url.startsWith(prefix)) continue
          if (fs.existsSync(path.join(server.config.publicDir, url))) return next()
          const root = path.resolve(dir)
          const file = path.resolve(root, '.' + url.slice(prefix.length - 1))
          if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next()
          res.setHeader('Content-Type', file.endsWith('.json') ? 'application/json' : file.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream')
          fs.createReadStream(file).pipe(res)
          return
        }
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages menyajikan situs di /<nama-repo>/; diisi lewat BASE_PATH saat build di CI
  base: process.env.BASE_PATH || '/',
  plugins: [react(), tailwindcss(), externalDataDirs()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
