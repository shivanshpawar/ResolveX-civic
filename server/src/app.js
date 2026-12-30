import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import compression from 'compression'
import cookieParser from 'cookie-parser'
import { apiMiddlewares, commonMiddlewares } from './middleware/security.js'
import env from './config/env.js'
import { serveClient } from './client.js'
import apiRoutes from './routes/index.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const app = express()

if (env.trustProxyHops) app.set('trust proxy', env.trustProxyHops)
app.use(...commonMiddlewares)
app.use(compression())

// All API routes
app.use(
  '/api',
  express.json(),
  express.urlencoded({ extended: false }),
  cookieParser(),
  ...apiMiddlewares,
)
app.use('/api/v1', apiRoutes)
app.use('/api', notFoundHandler)

// Serve the SPA only when this process was deployed with its built client.
// A separately deployed API service must still run with NODE_ENV=production.
const clientDist = path.resolve(__dirname, '../../client/dist')
const clientEntry = path.join(clientDist, 'app.html')

if (env.nodeEnv === 'production' && existsSync(clientEntry)) {
  serveClient(app, clientDist, env.clientUrl)
} else {
  app.get('/', (_req, res) => {
    res.json({
      success: true,
      message: 'ResolveX API is running',
      health: '/api/v1/health',
    })
  })
}

app.use(notFoundHandler)
app.use(errorHandler)

export default app
