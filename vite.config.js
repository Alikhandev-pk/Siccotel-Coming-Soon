import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Serves the real subscription endpoint inside `npm run dev`.
const api = () => ({
  name: 'hiqo-api',
  async configureServer(server) {
    const { createStore } = await import('./server/store.js')
    const { createSubscribeHandler } = await import('./server/subscribe.js')
    server.middlewares.use('/api/subscribe', createSubscribeHandler(createStore()))
  },
})

export default defineConfig({
  plugins: [react(), tailwindcss(), api()],
  server: { port: 3000, strictPort: true, watch: { ignored: ['**/data/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1000 },
})
