import { defineConfig, loadEnv } from 'vite'
import process from 'node:process'
import react from '@vitejs/plugin-react'

const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function isLoopbackUrl(value) {
  try {
    return loopbackHosts.has(new URL(value).hostname)
  } catch {
    return false
  }
}

function isRenderSubdomain(value) {
  try {
    return new URL(value).hostname.endsWith('.onrender.com')
  } catch {
    return false
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  if (mode === 'production') {
    const invalidKey = ['VITE_API_BASE_URL', 'VITE_SOCKET_URL'].find(
      (key) => env[key] && (isLoopbackUrl(env[key]) || isRenderSubdomain(env[key])),
    )
    if (invalidKey) {
      throw new Error(
        `${invalidKey} must be unset for the same-origin production deployment; do not target localhost or a separate *.onrender.com service.`,
      )
    }
  }

  return {
    plugins: [react()],
    server: {
      port: 5173,
      hmr: false,
      proxy: {
        '/api': { target: 'http://localhost:5000', changeOrigin: true },
        '/socket.io': { target: 'http://localhost:5000', ws: true, changeOrigin: true },
      },
    },
  }
})
