import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import mongoose from 'mongoose'
import sharp from 'sharp'
import { mapPin, reviewFields } from './services/issue.service.js'
import { mapQuerySchema, updateIssueSchema } from './validators/issue.validator.js'

test('pin projection distinguishes missing coordinates, legacy defaults and valid zeros', () => {
  const fields = { _id: 'id', title: 'Pothole', category: 'Road', status: 'new' }
  assert.equal(
    mapPin({ ...fields, latitude: null, longitude: null, locationGeo: { coordinates: [0, 0] } }),
    null,
  )
  assert.equal(mapPin({ ...fields, latitude: 0, longitude: 181 }), null)
  assert.deepEqual(
    mapPin({ ...fields, latitude: 0, longitude: 15, reportedBy: { email: 'private' } }),
    { ...fields, latitude: 0, longitude: 15 },
  )
  assert.deepEqual(mapPin({ ...fields, locationGeo: { coordinates: [77, 18] } }), {
    ...fields,
    latitude: 18,
    longitude: 77,
  })
  assert.equal(mapQuerySchema.safeParse({ query: { cursor: 'bad' } }).success, false)
  assert.equal(mapQuerySchema.safeParse({ query: { limit: 501 } }).success, false)
  assert.equal(
    updateIssueSchema.safeParse({ params: { id: '1'.repeat(24) }, body: { latitude: 12 } }).success,
    false,
  )
})
test('reopening a report clears old rejection and resolution details', () => {
  const fields = reviewFields({ status: 'in_review' }, 'reviewer', { resolvedAt: new Date() })
  assert.equal(fields.rejectionReason, '')
  assert.equal(fields.resolvedAt, null)
  assert.equal(fields.reviewedBy, 'reviewer')
})

// Use only a newly generated database on an explicitly selected loopback server.
const port = process.env.TEST_MONGO_PORT
test(
  'cross-origin sessions, report lifecycle, live pins and moderation',
  { skip: !port, timeout: 60000 },
  async (t) => {
    assert.match(port, /^\d{1,5}$/)
    const dbName = 'resolvex_test_' + randomUUID().replaceAll('-', '')
    const origin = 'https://resolvex-client.onrender.com'
    Object.assign(process.env, {
      NODE_ENV: 'production',
      CLIENT_URL: origin,
      CLIENT_URL_EXTRA: '',
      COOKIE_SAME_SITE: 'none',
      MONGODB_URI: 'mongodb://127.0.0.1:' + port + '/' + dbName,
      JWT_ACCESS_SECRET: randomUUID(),
      JWT_REFRESH_SECRET: randomUUID(),
      IMAGEKIT_PUBLIC_KEY: 'test',
      IMAGEKIT_PRIVATE_KEY: 'test',
      IMAGEKIT_URL_ENDPOINT: 'https://ik.imagekit.io/mock',
      GEOCODER_URL: '',
    })
    const { default: app } = await import('./app.js')
    const { initSocket } = await import('./socket/index.js')
    const { default: kit } = await import('./config/imagekit.js')
    const { default: User } = await import('./models/User.js')
    const { default: Issue } = await import('./models/Issue.js')
    const { default: Comment } = await import('./models/Comment.js')
    const { default: Upvote } = await import('./models/Upvote.js')
    const { io: connect } = createRequire(new URL('../../client/package.json', import.meta.url))(
      'socket.io-client',
    )
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 4000 })
    t.after(async () => {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    })
    await Promise.all([User.init(), Issue.init(), Comment.init(), Upvote.init()])
    const server = http.createServer(app)
    const io = initSocket(server, [origin])
    app.set('io', io)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = 'http://127.0.0.1:' + server.address().port
    const socket = connect(base, { extraHeaders: { Origin: origin } })
    t.after(async () => {
      socket.disconnect()
      await io.close()
    })
    socket.on('connect', () => socket.emit('map:join'))
    await once(socket, 'connect')
    const initialRevision = await socket.timeout(3000).emitWithAck('map:join')
    const nextChange = () =>
      once(socket, 'map:change', { signal: AbortSignal.timeout(5000) }).then(([data]) => data)
    async function request(route, cookie = '', method = 'GET', body, status = 200) {
      const multipart = body instanceof FormData
      const r = await fetch(base + '/api/v1' + route, {
        method,
        headers: {
          Origin: origin,
          Cookie: cookie,
          ...(multipart ? {} : { 'Content-Type': 'application/json' }),
        },
        body: multipart ? body : JSON.stringify(body),
      })
      const json = await r.json()
      assert.equal(r.status, status, route + ' ' + JSON.stringify(json))
      assert.equal(r.headers.get('access-control-allow-origin'), origin)
      return { ...json, cookies: r.headers.getSetCookie() }
    }
    const cookies = (result) => result.cookies.map((c) => c.split(';')[0]).join('; ')
    const account = {
      email: 'resident@example.test',
      fullName: 'Test Resident',
      password: randomUUID() + 'A9',
    }
    const registration = await request('/auth/register', '', 'POST', account, 201)
    assert.equal(registration.cookies.length, 2)
    for (const cookie of registration.cookies)
      for (const attr of ['HttpOnly', 'Secure', 'Partitioned', 'SameSite=None'])
        assert.ok(cookie.includes(attr))
    let user = cookies(registration)
    const refresh = user.split('; ')[1]
    const restored = await request('/auth/session', refresh, 'POST')
    assert.equal(restored.data.email, account.email)
    user = cookies(restored)
    assert.match(restored.cookies[0], /^accessToken=/)
    await request('/users/me', user, 'PATCH', {
      phone: '',
      address: 'Park Road',
      bio: 'Test profile',
    })
    assert.equal((await request('/auth/session', user, 'POST')).data.address, 'Park Road')
    const staff = await request(
      '/auth/register',
      '',
      'POST',
      { ...account, email: 'staff@example.test' },
      201,
    )
    await User.findByIdAndUpdate(staff.data.id, { role: 'moderator' })
    const mod = cookies(staff)
    const report = {
      title: 'Leaking water main',
      category: 'Water Supply',
      description: 'Water is leaking at the park entrance',
      location: 'Park Road',
      latitude: 18,
      longitude: 77,
    }
    assert.equal((await request('/issues/map')).meta.revision, initialRevision)
    const created = nextChange()
    const result = await request(
      '/issues',
      user,
      'POST',
      { ...report, status: 'resolved', upvotes: 99 },
      201,
    )
    const id = result.data._id
    assert.equal((await created).pin.status, 'new')
    const updatedRevision = await socket.timeout(3000).emitWithAck('map:join')
    assert.notEqual(updatedRevision, initialRevision)
    assert.equal((await request('/issues/map')).meta.revision, updatedRevision)
    assert.equal(result.data.upvotes, 0)
    const path = '/issues/' + id
    await request(path, user, 'PATCH', { status: 'resolved' }, 403)
    await request('/issues', mod, 'POST', report, 403)
    assert.equal((await request(path)).data.reportedBy.email, undefined)
    const moved = nextChange()
    await request(path, user, 'PATCH', { latitude: 18.1, longitude: 77.1 })
    assert.equal((await moved).pin.latitude, 18.1)
    const reviewed = nextChange()
    await request('/admin' + path, mod, 'PATCH', { status: 'resolved' })
    assert.equal((await reviewed).pin.status, 'resolved')
    const bulk = nextChange()
    await request('/admin/issues/bulk-moderate', mod, 'POST', {
      status: 'in_progress',
      issueIds: [id],
    })
    assert.equal((await bulk).pin.status, 'in_progress')
    assert.equal((await request(path)).data.resolvedAt, null)
    assert.equal((await request('/analytics/summary')).data.inProgressIssues, 1)
    assert.ok((await request('/notifications', user)).meta.unreadCount >= 2)
    await request('/notifications/read-all', user, 'POST')
    assert.equal((await request('/notifications', user)).meta.unreadCount, 0)
    assert.equal((await request(path + '/upvote', mod, 'POST')).data.upvotes, 1)
    const comments = '/comments/issue/' + id
    const root = await request(comments, mod, 'POST', { text: 'Can you confirm?' }, 201)
    await request(comments, user, 'POST', { text: 'Confirmed', parentId: root.data._id }, 201)
    await request('/comments/' + root.data._id, mod, 'DELETE')
    assert.equal((await request(path)).data.commentsCount, 1)
    let attempt = 0
    const cleanup = []
    t.mock.method(kit, 'upload', async ({ fileName }) => {
      if (++attempt === 2) throw new Error('simulated upload failure')
      return {
        url: 'https://ik.imagekit.io/mock/photo.jpg',
        fileId: randomUUID(),
        name: fileName,
        size: 100,
      }
    })
    t.mock.method(kit, 'deleteFile', async (id) => cleanup.push(id))
    const jpeg = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } })
      .jpeg()
      .toBuffer()
    const photos = (...names) => {
      const data = new FormData()
      for (const name of names)
        data.append(
          'images',
          new Blob(
            [
              jpeg,
              Buffer.alloc(
                name === 'large'
                  ? 10 * 1024 * 1024 + 1
                  : name === 'boundary'
                    ? 10 * 1024 * 1024
                    : jpeg.length,
              ).subarray(jpeg.length),
            ],
            { type: 'image/jpeg' },
          ),
          name + '.jpg',
        )
      return data
    }
    await request(path + '/images', user, 'POST', photos('large'), 413)
    await request(path + '/images', user, 'POST', photos('first', 'bad'), 500)
    assert.equal(cleanup.length, 1)
    await request(path + '/images', user, 'POST', photos('boundary'), 201)
    assert.equal((await request(path)).data.images.length, 1)
    await Issue.insertMany(
      Array.from({ length: 103 }, (_, i) => ({
        ...report,
        title: 'Report ' + i,
        reportedBy: registration.data.id,
      })),
    )
    const page = await request('/issues/map?limit=100')
    assert.equal(page.data.length, 100)
    assert.equal(page.data[0].reportedBy, undefined)
    const rest = await request('/issues/map?cursor=' + page.meta.nextCursor)
    assert.equal(rest.data.length, 4)
    assert.equal(rest.meta.nextCursor, null)
    assert.equal(new Set([...page.data, ...rest.data].map((p) => p._id)).size, 104)
    const secondPage = await request('/admin/issues?page=2&limit=100', mod)
    assert.equal(secondPage.meta.total, 104)
    assert.equal(secondPage.data.length, 4)
    assert.equal((await request('/admin/issues?search=leaking', mod)).meta.total, 1)
    assert.equal((await request('/admin/issues?search=.*', mod)).meta.total, 0)
    const removed = nextChange()
    await request(path, user, 'DELETE')
    assert.deepEqual(await removed, { issueId: id, pin: null })
    assert.equal(await Comment.countDocuments({ issueId: id }), 0)
    assert.equal(await Upvote.countDocuments({ issueId: id }), 0)
    assert.equal(cleanup.length, 2)
    await request('/admin/users', mod, 'GET', undefined, 403)
    await User.findByIdAndUpdate(staff.data.id, { role: 'admin' })
    const accounts = await request('/admin/users?search=resident%40example.test', mod)
    assert.equal(accounts.meta.total, 1)
    assert.equal(accounts.data[0].passwordHash, undefined)
    await request('/admin/users/' + staff.data.id + '/role', mod, 'PATCH', { role: 'user' }, 403)
    await request(
      '/admin/users/' + staff.data.id + '/suspend',
      mod,
      'PATCH',
      { suspended: true },
      403,
    )
    const subscriber = connect(base, { extraHeaders: { Origin: origin, Cookie: user } })
    t.after(() => subscriber.disconnect())
    await once(subscriber, 'connect')
    const received = once(subscriber, 'notification:new', { signal: AbortSignal.timeout(3000) })
    const target = '/admin/users/' + registration.data.id
    await request(target + '/role', mod, 'PATCH', { role: 'moderator' })
    assert.equal((await received)[0].type, 'account_role_changed')
    assert.equal((await request('/auth/session', user, 'POST')).data.role, 'moderator')
    await request(target + '/role', mod, 'PATCH', { role: 'user' })
    const suspended = once(subscriber, 'account:suspended', { signal: AbortSignal.timeout(3000) })
    await request(target + '/suspend', mod, 'PATCH', { suspended: true })
    await suspended
    await request('/users/me', user, 'GET', undefined, 401)
    await request(target + '/suspend', mod, 'PATCH', { suspended: false })
    await request('/users/me', user, 'GET', undefined, 401)
    user = cookies(await request('/auth/login', '', 'POST', account))
    const logout = await request('/auth/logout', user, 'POST')
    assert.ok(logout.cookies.every((c) => c.includes('Partitioned') && c.includes('1970')))
    assert.equal((await request('/auth/login', '', 'POST', account)).data.id, registration.data.id)
  },
)
