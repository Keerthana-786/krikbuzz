import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Emits /sw.js with the list of files that make up the offline app shell. */
function serviceWorker() {
  const render = (files, version) =>
    readFileSync(new URL('./sw/sw.js', import.meta.url), 'utf8')
      .replace('self.__PRECACHE__', JSON.stringify(files))
      .replace('self.__VERSION__', JSON.stringify(version))
  return {
    name: 'boundaryverse-service-worker',
    configureServer(server) {
      server.middlewares.use('/sw.js', (_, res) => {
        res.setHeader('Content-Type', 'text/javascript')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(render([], 'dev'))
      })
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        // The 3D engine is left out: phones on the 2D view never need it. Devices that use it save it on
        // first visit. Of the fonts, only the Latin files the interface uses are included.
        const built = Object.keys(bundle).filter((f) =>
          f.endsWith('.js') ? !/\/(three|World)-/.test(f) : f.endsWith('.css') || /-latin-\d+-normal-.*\.woff2$/.test(f)
        )
        const icons = readdirSync(new URL('./public/icons/', import.meta.url)).map((f) => `/icons/${f}`)
        const files = ['/index.html', '/manifest.webmanifest', '/favicon.svg', ...icons, ...built.map((f) => `/${f}`)]
        const hash = createHash('sha256')
        Object.keys(bundle).sort().forEach((f) => hash.update(f).update(bundle[f].code || bundle[f].source || ''))
        hash.update(render([], ''))
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: render(files, hash.digest('hex').slice(0, 12)) })
      },
    },
  }
}

const proxy = {
  '/api': { target: 'http://localhost:8000', changeOrigin: true },
  '/ws': { target: 'ws://localhost:8000', ws: true },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  build: {
    // three.js is one library that only the 3D world loads, so a separate long-cached file is the useful split
    chunkSizeWarningLimit: 750,
    rollupOptions: { output: { manualChunks: (id) => (/node_modules\/three\//.test(id) ? 'three' : undefined) } },
  },
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
})
