import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Khi chạy dev: Vite (5173) chuyển /api sang wrangler dev (8787)
export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1000 },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
})
