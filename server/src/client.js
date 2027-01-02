import { readFileSync } from 'node:fs'
import path from 'node:path'
import express from 'express'
import Issue from './models/Issue.js'
import { notFoundHandler } from './middleware/errorHandler.js'
import { asyncHandler } from './utils/asyncHandler.js'

// Only build output and the validated deployment origin go into the HTML.
export function serveClient(app, dist, origin) {
  const template = readFileSync(path.join(dist, 'index.html'), 'utf8')
  const builtOrigin = template.match(/name="site-origin" content="([^"]+)"/)?.[1]
  const read = (file) => {
    const body = readFileSync(path.join(dist, file), 'utf8')
    return builtOrigin
      ? body
          .replaceAll(builtOrigin, origin)
          .replaceAll(builtOrigin.replace(/^http/, 'ws'), origin.replace(/^http/, 'ws'))
      : body
  }
  const pages = new Map()
  const indexable = new Set(['/', '/issues', '/analytics', '/map'])
  for (const route of [
    ...indexable,
    '/login',
    '/register',
    '/admin',
    '/admin/analytics',
    '/profile',
    '/dashboard',
    '/issues/new',
    '/notifications',
    '/issues/:id',
    '*',
  ]) {
    const file =
      route === '/'
        ? 'index'
        : route === '*'
          ? '404'
          : route === '/issues/:id'
            ? 'app'
            : route.slice(1).replaceAll('/', '-')
    pages.set(route, read(file + '.html'))
  }
  app.use(
    '/assets',
    express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', redirect: false }),
    notFoundHandler,
  )
  for (const file of ['favicon.ico', 'logo.webp', 'social.png']) {
    app.get('/' + file, (_req, res) => res.sendFile(path.join(dist, file), { maxAge: '7d' }))
  }
  app.get('/index.html', (_req, res) => res.redirect(301, '/'))
  app.get('/robots.txt', (_req, res) => res.type('text').send(read('robots.txt')))
  app.get('/sitemap.xml', (_req, res) => res.type('application/xml').send(read('sitemap.xml')))
  app.get(
    '*',
    asyncHandler(async (req, res) => {
      const route = req.path.toLowerCase().replace(/\/+$/, '') || '/'
      if (pages.has(route) && route !== req.path && route !== '/issues/:id') {
        return res.redirect(301, route + req.originalUrl.slice(req.path.length))
      }
      let key = route
      if (/^\/issues\/[a-f\d]{24}$/.test(route)) {
        const issue = await Issue.exists({ _id: route.slice('/issues/'.length) })
        key = issue ? '/issues/:id' : '*'
      } else if (!pages.has(route) || route === '/issues/:id') {
        key = '*'
      }
      if (key === '*') res.status(404)
      if (!indexable.has(key)) res.set('X-Robots-Tag', 'noindex')
      res.set('Cache-Control', 'no-cache').type('html').send(pages.get(key))
    }),
  )
}
