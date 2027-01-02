import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import http from 'node:http'
import test, { before, after } from 'node:test'

Object.assign(process.env, {
  NODE_ENV: 'production',
  CLIENT_URL: 'https://civic.example/',
  CLIENT_URL_EXTRA: '',
  COOKIE_SAME_SITE: 'lax',
  TRUST_PROXY_HOPS: '0',
  JWT_ACCESS_SECRET: 'a'.repeat(48),
  JWT_REFRESH_SECRET: 'b'.repeat(48),
  IMAGEKIT_PUBLIC_KEY: 'test',
  IMAGEKIT_PRIVATE_KEY: 'test',
  IMAGEKIT_URL_ENDPOINT: 'https://ik.imagekit.io/test',
})

const { default: app } = await import('./app.js')
const { default: Issue } = await import('./models/Issue.js')
const built = existsSync(new URL('../../client/dist/app.html', import.meta.url))
let server
let origin

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(`${origin}${path}`, { agent: false, ...options }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          contentType: res.headers['content-type'] || '',
          body: Buffer.concat(chunks).toString(),
        })
      })
    })
    req.on('error', reject)
    req.end()
  })
}

before(async () => {
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = `http://127.0.0.1:${server.address().port}`
})
after(() => new Promise((resolve) => server.close(resolve)))

test('production app responds at root and separates liveness from database readiness', async () => {
  const [root, health, ready] = await Promise.all([
    request('/'),
    request('/api/v1/health'),
    request('/api/v1/ready'),
  ])

  assert.equal(root.status, 200)
  assert.match(root.contentType, built ? /text\/html/ : /application\/json/)
  assert.equal(ready.status, 503)
  assert.equal(health.status, 200)
  assert.equal(health.headers['x-frame-options'], 'DENY')
  assert.equal(health.headers['x-content-type-options'], 'nosniff')
  assert.match(health.headers['strict-transport-security'], /max-age=31536000/)
  assert.equal(health.headers['referrer-policy'], 'strict-origin-when-cross-origin')
  assert.match(health.headers['content-security-policy'], /frame-ancestors 'none'/)
  assert.deepEqual(JSON.parse(health.body), {
    success: true,
    message: 'ResolveX backend is healthy',
  })
})

test('anonymous bootstrap does not weaken protected endpoints or allow credential caching', async () => {
  const session = await request('/api/v1/auth/session', { method: 'POST' })
  assert.equal(session.status, 200)
  assert.deepEqual(JSON.parse(session.body), { success: true, data: null })
  assert.match(session.headers['cache-control'], /no-store/)
  assert.equal(session.headers['x-robots-tag'], 'noindex')
  assert.equal((await request('/api/v1/auth/me')).status, 401)
  assert.equal((await request('/api/v1/admin/stats')).status, 401)
  assert.equal(
    (
      await request('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { cookie: 'refreshToken=expired' },
      })
    ).status,
    401,
  )
  assert.equal(
    (
      await request('/api/v1/auth/session', {
        method: 'POST',
        headers: { origin: 'https://other.example' },
      })
    ).status,
    403,
  )
  const missing = await request('/api/v1/unknown')
  assert.equal(missing.status, 404)
  assert.match(missing.contentType, /application\/json/)
})

test(
  'discovery documents and prerendered public pages use the configured origin',
  { skip: !built },
  async () => {
    const robots = await request('/robots.txt')
    assert.match(robots.contentType, /text\/plain/)
    assert.ok(robots.body.includes('Sitemap: https://civic.example/sitemap.xml'))
    const sitemap = await request('/sitemap.xml')
    assert.match(sitemap.contentType, /application\/xml/)
    assert.equal(sitemap.body.match(/<loc>/g).length, 4)
    const titles = new Set()
    for (const path of ['/', '/issues', '/analytics', '/map']) {
      const url = 'https://civic.example' + path
      const page = await request(path + '?source=smoke', { headers: { host: 'other.example' } })
      assert.equal(page.status, 200)
      assert.ok(sitemap.body.includes(`<loc>${url}</loc>`))
      assert.ok(page.body.includes(`rel="canonical" href="${url}"`))
      assert.ok(page.body.includes(`property="og:url" content="${url}"`))
      assert.match(page.body, /name="robots" content="index, follow"/)
      assert.match(page.body, /name="description" content=".{50,}"/)
      assert.equal(page.body.match(/<h1\b/g)?.length, 1)
      assert.doesNotMatch(page.body, /other\.example|fonts\.googleapis|localhost|node_modules/)
      assert.equal(page.headers['cache-control'], 'no-cache')
      assert.match(page.headers['content-security-policy'], /script-src 'self'/)
      titles.add(page.body.match(/<title>(.*?)<\/title>/)[1])
    }
    assert.equal(titles.size, 4)
  },
)

test('private pages, reports and 404s are not indexed', { skip: !built }, async (t) => {
  const existing = '678900000000000000000001'
  t.mock.method(Issue, 'exists', async ({ _id }) => _id === existing)
  for (const path of [
    '/login',
    '/register',
    '/profile',
    '/dashboard',
    '/notifications',
    '/admin',
    '/admin/analytics',
    '/issues/new',
    '/issues/' + existing,
  ]) {
    const page = await request(path)
    assert.equal(page.status, 200, path)
    assert.match(page.body, /name="robots" content="noindex/)
    assert.equal(page.headers['x-robots-tag'], 'noindex')
    assert.doesNotMatch(page.body, /rel="canonical"/)
  }
  for (const path of ['/missing', '/issues/bad-id', '/issues/678900000000000000000002']) {
    const page = await request(path)
    assert.equal(page.status, 404)
    assert.match(page.body, /Page Not Found/)
    assert.equal(page.headers['x-robots-tag'], 'noindex')
  }
  assert.equal((await request('/issues/')).headers.location, '/issues')
})

test(
  'hashed assets can be cached, compressed and never fall back to the HTML shell',
  { skip: !built },
  async () => {
    const { body } = await request('/')
    const path = body.match(/src="(\/assets\/[^"]+\.js)"/)[1]
    const script = await request(path, { headers: { 'accept-encoding': 'gzip' } })
    assert.equal(script.status, 200)
    assert.equal(script.headers['content-encoding'], 'gzip')
    assert.match(script.headers['cache-control'], /max-age=31536000, immutable/)
    assert.equal(script.headers['ratelimit-limit'], undefined)
    assert.match((await request('/logo.webp')).contentType, /image\/webp/)
    assert.match((await request('/social.png')).contentType, /image\/png/)
    const missing = await request('/assets/missing.js')
    assert.equal(missing.status, 404)
    assert.doesNotMatch(missing.contentType, /text\/html/)
  },
)
