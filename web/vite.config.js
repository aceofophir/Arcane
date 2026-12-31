import { defineConfig } from 'vite'

// The API runs separately; Vite forwards /api to it so cookies stay same-origin.
const api = { '/api': { target: process.env.API_URL ?? 'http://127.0.0.1:3000' } }

export default defineConfig({
  server: { port: 5173, proxy: api },
  preview: { port: 4173, proxy: api },
})
