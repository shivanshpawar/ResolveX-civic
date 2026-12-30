import { defineConfig, loadEnv } from 'vite'
import process from 'node:process'
import react from '@vitejs/plugin-react'
import { pages, routeFile } from './src/config/pages.js'

// Match the production static rewrites when testing a build with vite preview.
const previewPages = {
  name: 'preview-pages',
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.method !== 'GET' || !req.headers.accept?.includes('text/html')) return next()
      const url = new URL(req.url, 'http://localhost')
      const path = url.pathname.toLowerCase().replace(/\/+$/, '') || '/'
      const key = Object.hasOwn(pages, path)
        ? path
        : /^\/issues\/[^/]+$/.test(path)
          ? '/issues/:id'
          : '*'
      if (key === '*') res.statusCode = 404
      req.url = '/' + routeFile(key) + url.search
      next()
    })
  },
}

export default defineConfig(({ mode, isSsrBuild }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const api = env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') || '/api/v1'
  const socket = env.VITE_SOCKET_URL?.trim().replace(/\/+$/, '')
  if (mode === 'production') {
    if (env.RENDER && api === '/api/v1')
      throw new Error('Set VITE_API_BASE_URL for the Render static site')
    for (const [key, value, suffix] of [
      ['VITE_API_BASE_URL', api, '/api/v1'],
      ['VITE_SOCKET_URL', socket, ''],
    ]) {
      if (!value || value === suffix) continue
      const url = new URL(value)
      if (
        url.protocol !== 'https:' ||
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        url.origin + suffix !== value
      )
        throw new Error(
          `${key} must be a public HTTPS origin${suffix ? ' ending with ' + suffix : ''}`,
        )
    }
  }
  const proxy = {
    '/api': { target: 'http://localhost:5000', changeOrigin: true },
    '/socket.io': { target: 'http://localhost:5000', ws: true, changeOrigin: true },
  }
  return {
    plugins: [react(), previewPages],
    build: isSsrBuild
      ? {}
      : {
          manifest: true,
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (
                  /\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(
                    id,
                  )
                )
                  return 'react'
                if (id.includes('/node_modules/axios/')) return 'http'
                if (id.includes('/node_modules/date-fns/')) return 'dates'
              },
            },
          },
        },
    server: { port: 5173, proxy },
    preview: { proxy },
  }
})
