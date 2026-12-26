import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // three.js is one library that only the 3D world loads, so a separate long-cached file is the useful split
    chunkSizeWarningLimit: 750,
    rollupOptions: { output: { manualChunks: (id) => (/node_modules\/three\//.test(id) ? 'three' : undefined) } },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8000',
        ws: true,
      },
    },
  },
})
