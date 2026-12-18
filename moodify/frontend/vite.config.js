import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The app calls the API on its own origin (/api). In production Vercel
// forwards /api to the Cloudflare Worker (see vercel.json), because some
// Indonesian ISPs block *.workers.dev. The dev server does the same.
// Set API_PROXY_TARGET to point the dev server at another backend.
const API_TARGET =
  globalThis.process?.env.API_PROXY_TARGET || 'https://moodify-api.eziee496.workers.dev'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: true },
    },
  },
})
