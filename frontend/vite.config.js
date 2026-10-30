import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// У Docker API_URL=http://backend:8000; локально — бекенд на localhost:8000
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: { '/api': process.env.API_URL || 'http://localhost:8000' },
  },
})
