import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import test from 'node:test'

process.env.NODE_ENV = 'production'

const { default: app } = await import('./app.js')

function request(origin, path) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${origin}${path}`, { agent: false }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          contentType: res.headers['content-type'] || '',
          body: Buffer.concat(chunks).toString(),
        })
      })
    })
    req.on('error', reject)
  })
}

test('production app responds at the root and health endpoints', async (t) => {
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(
    () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  )

  const origin = `http://127.0.0.1:${server.address().port}`
  const [root, health] = await Promise.all([
    request(origin, '/'),
    request(origin, '/api/v1/health'),
  ])

  assert.equal(root.status, 200)
  assert.match(root.contentType, /text\/html|application\/json/)
  assert.equal(health.status, 200)
  assert.deepEqual(JSON.parse(health.body), {
    success: true,
    message: 'ResolveX backend is healthy',
  })
})
