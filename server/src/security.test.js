import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import mongoose from 'mongoose'
import sharp from 'sharp'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'

const port = process.env.TEST_MONGO_PORT
const name = 'resolvex_security_' + randomUUID().replaceAll('-', '')
const origin = 'https://test.example'
const account = {
  fullName: 'Example Resident',
  email: 'first@example.test',
  password: randomUUID(),
}
const other = { ...account, email: 'second@example.test' }
const report = {
  title: 'Broken pavement',
  description: 'Loose slab near a test intersection',
  category: 'Road & Pavement',
  location: 'Test Square',
  latitude: 18.53,
  longitude: 73.84,
}
const clientRequire = createRequire(new URL('../../client/package.json', import.meta.url))

let api, io, base, Session, User, Issue, Upvote, kit, owner, visitor, issueId
const sockets = []
const root = '/issues/'
const cookie = (result, key) =>
  result.cookies
    .split('; ')
    .find((pair) => pair.startsWith(key + '='))
    ?.slice(key.length + 1)
const timeout = () => ({ signal: AbortSignal.timeout(5000) })
async function request(url, credentials = '', method = 'GET', body, expected = 200, from = origin) {
  const multipart = body instanceof FormData
  const response = await fetch(base + '/api/v1' + url, {
    method,
    headers: {
      ...(from ? { Origin: from } : {}),
      Cookie: credentials,
      ...(multipart ? {} : { 'Content-Type': 'application/json' }),
    },
    body: multipart ? body : JSON.stringify(body),
  })
  const result = await response.json()
  if (expected !== null)
    assert.equal(
      response.status,
      expected,
      method + ' ' + url + ' ' + response.status + ' ' + (result.message ?? ''),
    )
  return {
    ...result,
    status: response.status,
    headers: response.headers,
    cookies: response.headers
      .getSetCookie()
      .map((v) => v.split(';')[0])
      .join('; '),
  }
}
const login = async (data) => request('/auth/login', '', 'POST', data)
const refresh = (cookies, status = 200) => request('/auth/refresh', cookies, 'POST', {}, status)
async function subscriber(cookies = '') {
  const { io: connect } = clientRequire('socket.io-client')
  const socket = connect(base, {
    forceNew: true,
    reconnection: false,
    transports: ['websocket'],
    extraHeaders: { Cookie: cookies, Origin: origin },
  })
  sockets.push(socket)
  await once(socket, 'connect', timeout())
  return socket
}
function multipart(items, field = 'images') {
  const form = new FormData()
  for (const [bytes, mime = 'image/jpeg'] of items)
    form.append(field, new Blob([bytes], { type: mime }), 'original-private-name.jpg')
  return form
}
function assertPublic(issue) {
  assert.equal(issue.latitude, report.latitude)
  assert.equal(issue.longitude, report.longitude)
  assert.equal(issue.reportedBy.fullName, account.fullName)
  for (const field of [
    'reviewedBy',
    'reviewedAt',
    'rejectionReason',
    'locationGeo',
    '__v',
    'userId',
  ])
    assert.ok(!(field in issue), field)
  assert.deepEqual(Object.keys(issue.reportedBy).sort(), ['avatarUrl', 'fullName'])
  assert.deepEqual(Object.keys(issue.images[0]).sort(), ['thumbnailUrl', 'url'])
}

describe(
  'security and data integrity on an isolated loopback database',
  { skip: !port, concurrency: false, timeout: 100000 },
  () => {
    before(async () => {
      assert.match(port, /^\d{1,5}$/)
      const uri = 'mongodb://127.0.0.1:' + port + '/' + name
      Object.assign(process.env, {
        MONGODB_URI: uri,
        NODE_ENV: 'production',
        CLIENT_URL: origin,
        CLIENT_URL_EXTRA: '',
        COOKIE_SAME_SITE: 'none',
        TRUST_PROXY_HOPS: '0',
        JWT_ACCESS_SECRET: randomUUID(),
        JWT_REFRESH_SECRET: randomUUID(),
        JWT_ACCESS_EXPIRES: '24h',
        JWT_REFRESH_EXPIRES: '7d',
        IMAGEKIT_PUBLIC_KEY: 'fake',
        IMAGEKIT_PRIVATE_KEY: 'fake',
        IMAGEKIT_URL_ENDPOINT: 'https://ik.imagekit.io/mock',
        GEOCODER_URL: '',
      })
      const { default: app } = await import('./app.js')
      const { initSocket } = await import('./socket/index.js')
      ;({ default: kit } = await import('./config/imagekit.js'))
      ;({ Session, User, Issue, Upvote } = mongoose.models)
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 })
      await Promise.all([Session.init(), User.init(), Issue.init(), Upvote.init()])
      api = http.createServer(app)
      io = initSocket(api, [origin])
      app.set('io', io)
      api.listen(0, '127.0.0.1')
      await once(api, 'listening')
      base = 'http://127.0.0.1:' + api.address().port
      owner = await request('/auth/register', '', 'POST', account, 201)
      visitor = await request('/auth/register', '', 'POST', other, 201)
      issueId = (await request('/issues', owner.cookies, 'POST', report, 201)).data._id
    })
    after(async () => {
      for (const s of sockets) s.disconnect()
      await io?.close()
      if (mongoose.connection.name === name) await mongoose.connection.dropDatabase()
      await mongoose.disconnect()
    })

    it('denies anonymous and cross-account changes and limits privileged routes', async () => {
      const path = root + issueId
      await request(path, '', 'PATCH', { title: 'Not allowed' }, 401)
      await request(path, visitor.cookies, 'PATCH', { status: 'resolved' }, 403)
      await request(path, visitor.cookies, 'DELETE', undefined, 403)
      await request('/admin/issues', owner.cookies, 'GET', undefined, 403)
      await request(path, owner.cookies, 'PATCH', { status: 'resolved' }, 403)
      await request('/auth/session', owner.cookies, 'POST', {}, 403, 'https://untrusted.example')
      await request('/auth/logout', owner.cookies, 'POST', {}, 403, null)
      await request('/auth/me', owner.cookies)
    })

    it('only the winning concurrent refresh sets cookies and reuse revokes that family', async () => {
      const loginResult = await login(account)
      const claims = jwt.decode(cookie(loginResult, 'accessToken'))
      assert.ok(claims.exp - claims.iat <= 900)
      const original = cookie(loginResult, 'refreshToken')
      const doc = await Session.collection.findOne({ _id: claims.sid })
      assert.match(doc.refreshHash, /^[a-f0-9]{64}$/)
      assert.ok(!JSON.stringify(doc).includes(original))
      const attempts = await Promise.all([
        refresh(loginResult.cookies, null),
        refresh(loginResult.cookies, null),
      ])
      assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409])
      assert.equal(attempts.find((r) => r.status === 409).cookies, '')
      const winner = attempts.find((r) => r.status === 200)
      assert.notEqual(cookie(winner, 'refreshToken'), original)
      const client = await subscriber(winner.cookies)
      await request('/auth/me', winner.cookies)
      await Session.updateOne(
        { _id: claims.sid },
        { $set: { rotatedAt: new Date(Date.now() - 60000) } },
      )
      const closed = once(client, 'disconnect', timeout())
      await refresh(loginResult.cookies, 401)
      await closed
      await refresh(winner.cookies, 401)
      await request('/auth/me', winner.cookies, 'GET', undefined, 401)
      await request('/auth/me', owner.cookies)
    })

    it('rejects expired refresh credentials and ignores expired sessions before TTL cleanup', async () => {
      const fresh = await login(account)
      const token = jwt.decode(cookie(fresh, 'refreshToken'))
      const expired = jwt.sign(
        { ...token, exp: Math.floor(Date.now() / 1000) - 60 },
        process.env.JWT_REFRESH_SECRET,
      )
      await refresh('refreshToken=' + expired, 401)
      await Session.updateOne({ _id: token.sid }, { $set: { expiresAt: new Date(Date.now() - 5) } })
      await refresh(fresh.cookies, 401)
      await request('/auth/me', fresh.cookies, 'GET', undefined, 401)
      assert.equal((await request('/auth/session', fresh.cookies, 'POST')).data, null)
    })

    it('logout revokes only the selected session and closes its socket', async () => {
      const { cookies } = await login(account)
      const socket = await subscriber(cookies)
      const closed = once(socket, 'disconnect', timeout())
      await request('/auth/logout', cookies, 'POST')
      await closed
      await request('/auth/me', cookies, 'GET', undefined, 401)
      await refresh(cookies, 401)
      await request('/auth/me', owner.cookies)
      const stale = await subscriber(cookies)
      assert.ok(!io.sockets.sockets.get(stale.id).rooms.has('user:' + owner.data.id))
      stale.disconnect()
    })

    it('disconnects at access expiry and refuses private subscriptions from guests', async () => {
      const data = jwt.decode(cookie(owner, 'accessToken'))
      const short = jwt.sign(
        { ...data, exp: Math.floor(Date.now() / 1000) + 2 },
        process.env.JWT_ACCESS_SECRET,
      )
      const socket = await subscriber('accessToken=' + short)
      assert.ok(io.sockets.sockets.get(socket.id).rooms.has('user:' + owner.data.id))
      await once(socket, 'disconnect', timeout())
      const guest = await subscriber()
      assert.equal(
        await guest.timeout(2000).emitWithAck('issue:join', 'user:' + owner.data.id),
        false,
      )
      assert.equal(await guest.timeout(2000).emitWithAck('issue:join', issueId), true)
      assert.deepEqual([...io.sockets.sockets.get(guest.id).rooms], [guest.id, 'issue:' + issueId])
      guest.disconnect()
    })

    it('restricts private notifications to the recipient and rechecks moderation rights', async () => {
      const { createNotifications, createNotification } =
        await import('./services/notification.service.js')
      const recipient = await subscriber(visitor.cookies)
      const unrelated = await subscriber(owner.cookies)
      const deliveries = []
      const otherEvents = []
      recipient.on('notification:new', (n) => deliveries.push(n.type))
      unrelated.on('notification:new', (n) => otherEvents.push(n.type))
      await User.updateOne({ _id: visitor.data.id }, { $set: { role: 'moderator' } })
      const options = {
        userIds: [visitor.data.id],
        type: 'issue_created',
        roles: ['admin', 'moderator'],
        payload: { issueId },
        io,
      }
      const received = once(recipient, 'notification:new', timeout())
      const [staffOnly] = await createNotifications(options)
      await received
      await request('/admin/issues', visitor.cookies)
      assert.equal(
        (await request('/notifications/' + staffOnly.id + '/read', owner.cookies, 'PATCH')).data,
        null,
      )
      assert.equal((await request('/notifications', visitor.cookies)).meta.unreadCount, 1)
      await User.updateOne({ _id: visitor.data.id }, { $set: { role: 'user' } })
      await request('/admin/issues', visitor.cookies, 'GET', undefined, 403)
      // Simulate a queued role notification whose recipients were determined before demotion.
      await createNotifications(options)
      assert.equal((await request('/notifications', visitor.cookies)).meta.unreadCount, 0)
      const personal = once(recipient, 'notification:new', timeout())
      await createNotification({ userId: visitor.data.id, type: 'account_role_changed', io })
      await personal
      assert.deepEqual(deliveries, ['issue_created', 'account_role_changed'])
      assert.deepEqual(otherEvents, [])
      assert.ok(!io.sockets.sockets.get(unrelated.id).rooms.has('user:' + visitor.data.id))
      unrelated.disconnect()
      recipient.disconnect()
    })

    it('supports legacy bcrypt and distinguishes Unicode passwords beyond the old byte boundary', async () => {
      const { hashPassword, checkPassword } = await import('./utils/passwords.js')
      const prefix = '\u{1F3A8}'.repeat(18)
      const digest = await hashPassword(prefix + 'a')
      assert.equal(await checkPassword(prefix + 'a', digest), true)
      assert.equal(await checkPassword(prefix + 'b', digest), false)
      const ambiguous = await bcrypt.hash(prefix + 'a', 4)
      assert.equal(await checkPassword(prefix + 'b', ambiguous), false)
      assert.equal(await checkPassword(prefix, ambiguous), false)
      await assert.rejects(hashPassword('bad-example-\ud800'))
      assert.equal(await checkPassword(prefix, await hashPassword(prefix)), true)
      const shortLegacy = 'a'.repeat(71)
      assert.equal(await checkPassword(shortLegacy, await bcrypt.hash(shortLegacy, 4)), true)
      const legacy = { ...other, email: 'legacy@example.test' }
      await User.create({
        email: legacy.email,
        fullName: legacy.fullName,
        passwordHash: await bcrypt.hash(legacy.password, 4),
      })
      await login(legacy)
      const user = await User.findOne({ email: legacy.email }).select('+passwordHash')
      assert.ok(user.passwordHash.startsWith('scrypt-v1$'))
      const older = await login(legacy)
      const socket = await subscriber(older.cookies)
      const current = await login(legacy)
      const closed = once(socket, 'disconnect', timeout())
      await request('/users/me/password', current.cookies, 'PATCH', {
        currentPassword: legacy.password,
        newPassword: prefix + 'a',
      })
      await closed
      await refresh(older.cookies, 401)
      await refresh(current.cookies, 401)
      await request('/auth/login', '', 'POST', { ...legacy, password: prefix + 'b' }, 401)
      const valid = await login({ ...legacy, password: prefix + 'a' })
      const { replacePassword } = await import('./services/session.service.js')
      await replacePassword(
        await User.findById(user.id).select('+passwordHash'),
        await hashPassword(randomUUID()),
      )
      await refresh(valid.cookies, 401)
    })

    it('keeps storage, moderator and author identifiers off public HTTP and socket payloads', async () => {
      const path = root + issueId
      const guest = await subscriber()
      await guest.timeout(2000).emitWithAck('issue:join', issueId)
      const photo = {
        url: 'https://ik.imagekit.io/mock/public.jpg',
        thumbnailUrl: 'https://ik.imagekit.io/mock/small.jpg',
        fileId: 'internal',
        name: 'private.jpg',
      }
      await Issue.updateOne(
        { _id: issueId },
        {
          $set: {
            status: 'rejected',
            reviewedBy: visitor.data.id,
            reviewedAt: new Date(),
            rejectionReason: 'Internal feedback',
            images: [photo],
          },
        },
      )
      const updated = once(guest, 'issue:updated', timeout())
      await request(path, owner.cookies, 'PATCH', { title: 'Broken pavement near park' })
      assert.deepEqual((await updated)[0], { issueId })
      assertPublic((await request(path)).data)
      for (const url of [
        '/issues',
        '/issues/nearby/search?lat=18.53&lng=73.84',
        '/search?query=Broken',
        '/search?sort=upvotes',
      ]) {
        const data = (await request(url)).data
        assertPublic(data.find((row) => row._id === issueId))
      }
      const mine = (await request(path, owner.cookies)).data
      assert.ok(mine.isOwner && mine.images[0].id && mine.rejectionReason)
      assertPublic((await request(path, visitor.cookies)).data)
      const commentPosted = once(guest, 'comment:created', timeout())
      const comment = (
        await request(
          '/comments/issue/' + issueId,
          visitor.cookies,
          'POST',
          { text: 'Test comment' },
          201,
        )
      ).data
      assert.ok(comment.isOwner)
      assert.deepEqual((await commentPosted)[0], { issueId, commentId: comment._id })
      const [pub] = (await request('/comments/issue/' + issueId)).data
      assert.equal(pub.isOwner, false)
      assert.equal(pub.userId._id, undefined)
      await request('/comments/' + comment._id, owner.cookies, 'DELETE', undefined, 403)
      guest.disconnect()
    })

    it('uses idempotent votes for duplicate adds and concurrent removes, even with a stale legacy total', async () => {
      const route = root + issueId + '/upvote'
      const guest = await subscriber()
      await guest.timeout(2000).emitWithAck('issue:join', issueId)
      await Issue.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(issueId) },
        { $set: { upvotes: 42 } },
      )
      const changed = once(guest, 'upvote:changed', timeout())
      const send = (method) => request(route, visitor.cookies, method)
      const adds = await Promise.all(Array.from({ length: 5 }, () => send('PUT')))
      assert.ok(adds.every((r) => r.data.upvoted && r.data.upvotes === 1))
      assert.equal((await changed)[0].upvotes, 1)
      assert.equal((await send('POST')).data.upvotes, 1)
      assert.equal(await Upvote.countDocuments({ issueId }), 1)
      assert.equal((await request('/issues?sort=most_upvoted')).data[0].upvotes, 1)
      assert.equal((await request('/analytics/top-issues')).data[0].upvotes, 1)
      const removed = await Promise.all(Array.from({ length: 5 }, () => send('DELETE')))
      assert.ok(removed.every((r) => !r.data.upvoted && r.data.upvotes === 0))
      assert.equal(await Upvote.countDocuments({ issueId }), 0)
      assert.equal((await request(root + issueId)).data.upvotes, 0)
      guest.disconnect()
    })

    it('failed vote writes cannot change the published count', async (t) => {
      const route = root + issueId + '/upvote'
      const fail = () => {
        throw new Error('simulated failure')
      }
      const add = t.mock.method(Upvote, 'updateOne', fail)
      await request(route, visitor.cookies, 'PUT', undefined, 500)
      assert.equal((await request(root + issueId)).data.upvotes, 0)
      add.mock.restore()
      await request(route, visitor.cookies, 'PUT')
      t.mock.method(Upvote, 'deleteOne', fail)
      await request(route, visitor.cookies, 'DELETE', undefined, 500)
      assert.equal((await request(root + issueId)).data.upvotes, 1)
    })

    it('authorizes before parsing, rejects spoofed, invalid and oversized files, and validates avatars', async (t) => {
      const path = root + issueId + '/images'
      const jpeg = await sharp({ create: { width: 12, height: 9, channels: 3, background: 'red' } })
        .withExif({ IFD0: { Artist: 'Private name' } })
        .jpeg()
        .toBuffer()
      assert.ok((await sharp(jpeg).metadata()).exif)
      const upload = t.mock.method(kit, 'upload', async ({ fileName, file }) => {
        assert.ok(!fileName.includes('private') && !fileName.includes(owner.data.id))
        const info = await sharp(file).metadata()
        assert.ok(info.width)
        assert.equal(info.exif, undefined)
        return { name: fileName, url: 'https://ik.imagekit.io/mock/valid', fileId: randomUUID() }
      })
      const invalid = () => multipart([[Buffer.from('invalid')]])
      await request(path, '', 'POST', invalid(), 401)
      await request(path, visitor.cookies, 'POST', invalid(), 403)
      await request(path, owner.cookies, 'POST', invalid(), 400)
      await request(path, owner.cookies, 'POST', multipart([[jpeg, 'image/png']]), 400)
      await request(path, owner.cookies, 'POST', multipart([[jpeg.subarray(0, 24)]]), 400)
      await request(
        '/users/me/avatar',
        visitor.cookies,
        'POST',
        multipart([[Buffer.from('bad')]], 'avatar'),
        400,
      )
      const padded = Buffer.concat([jpeg, Buffer.alloc(7 * 1024 * 1024)])
      await request(path, owner.cookies, 'POST', multipart([[padded], [padded], [padded]]), 413)
      // Reuse a multipart boundary with a streamed body so no Content-Length precheck can help.
      const streaming = new Request(base + '/api/v1' + path, {
        method: 'POST',
        body: multipart([[padded], [padded], [padded]]),
      })
      const tooLarge = await fetch(streaming.url, {
        method: 'POST',
        headers: {
          Origin: origin,
          Cookie: owner.cookies,
          'Content-Type': streaming.headers.get('content-type'),
        },
        body: streaming.body,
        duplex: 'half',
      })
      assert.equal(tooLarge.status, 413)
      await tooLarge.text()
      assert.equal(upload.mock.callCount(), 0)
      const png = await sharp(jpeg).png().toBuffer()
      const webp = await sharp(jpeg).webp().toBuffer()
      await request(
        path,
        owner.cookies,
        'POST',
        multipart([
          [png, 'image/png'],
          [webp, 'image/webp'],
        ]),
        201,
      )
      await request('/users/me/avatar', visitor.cookies, 'POST', multipart([[jpeg]], 'avatar'))
      assert.equal(upload.mock.callCount(), 3)
      const remove = t.mock.method(kit, 'deleteFile', async () => {})
      const privateView = (await request(root + issueId, owner.cookies)).data
      const subdoc = privateView.images.at(-1).id
      await request(path + '/' + subdoc, visitor.cookies, 'DELETE', undefined, 403)
      assert.equal(remove.mock.callCount(), 0)
      await request(path + '/' + subdoc, owner.cookies, 'DELETE')
      assert.equal(remove.mock.callCount(), 1)
      assert.ok(
        !(await request(root + issueId, owner.cookies)).data.images.some((i) => i.id === subdoc),
      )
      const profile = (await request('/users/me', visitor.cookies)).data
      for (const key of ['avatarFileId', 'passwordHash', 'sessionVersion'])
        assert.ok(!(key in profile))
      const remaining = Number(
        (await request(path, owner.cookies, 'POST', invalid(), 400)).headers.get(
          'ratelimit-remaining',
        ),
      )
      assert.ok(remaining > 0 && remaining < 12)
      for (let i = 0; i < remaining; i++) await request(path, owner.cookies, 'POST', invalid(), 400)
      await request(path, owner.cookies, 'POST', invalid(), 429)
    })

    it('uses separate login and registration limits and counts successful registrations', async () => {
      const first = await request(
        '/auth/register',
        '',
        'POST',
        { ...account, email: 'quota@example.test' },
        201,
      )
      const left = Number(first.headers.get('ratelimit-remaining'))
      assert.equal(left, 7)
      for (let i = 0; i < left; i++) await request('/auth/register', '', 'POST', {}, 400)
      await request('/auth/register', '', 'POST', {}, 429)
      const bad = await request('/auth/login', '', 'POST', {}, 400)
      const logins = Number(bad.headers.get('ratelimit-remaining'))
      assert.ok(logins > 10 && logins < 20)
      await login(account)
      for (let i = 0; i < logins; i++) await request('/auth/login', '', 'POST', {}, 400)
      await request('/auth/login', '', 'POST', {}, 429)
    })
  },
)
