import http from 'node:http'
import mongoose from 'mongoose'
import app from './app.js'
import env, { assertRequiredEnv } from './config/env.js'
import { connectDb } from './config/db.js'
import { initSocket } from './socket/index.js'

async function bootstrap() {
  assertRequiredEnv()
  await connectDb(env.mongodbUri)
  // Refuse traffic until the unique vote key and session expiry index are ready.
  await Promise.all([
    mongoose.model('Upvote').init(),
    mongoose.model('Session').init(),
    mongoose.model('User').init(),
  ])

  const server = http.createServer(app)
  const io = initSocket(server, env.clientOrigins)
  app.set('io', io)

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${env.port} is already in use. Stop the other process or change PORT.`)
      process.exit(1)
    }
    throw error
  })

  server.listen(env.port, env.host, () => {
    console.log(`ResolveX backend running on http://${env.host}:${env.port}`)
  })

  let closing = false
  async function shutdown() {
    if (closing) return
    closing = true
    setTimeout(() => process.exit(1), 15000).unref()
    try {
      // Socket.IO also closes its HTTP server and drains outstanding requests.
      await io.close()
      await mongoose.disconnect()
    } catch (error) {
      console.error('Shutdown failed', error.message)
      process.exitCode = 1
    }
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

bootstrap().catch((error) => {
  console.error('Failed to boot server', error.name, error.code)
  process.exit(1)
})
