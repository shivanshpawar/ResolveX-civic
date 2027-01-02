import { shouldHydrate } from '../src/config/hydration.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { pages, routeFile } from '../src/config/pages.js'
import { issueCoordinates, hasCoordinates } from '../src/components/issues/coordinates.js'

const output = (file) => new URL('../dist/' + file, import.meta.url)
const built = existsSync(output('app.html'))

test('location picker and report pages agree on coordinate bounds and legacy points', () => {
  assert.ok(hasCoordinates(0, 0))
  assert.ok(hasCoordinates(-90, 180))
  for (const invalid of [NaN, null, undefined, '', 91, -91])
    assert.equal(hasCoordinates(invalid, 0), false)
  assert.equal(issueCoordinates({ locationGeo: { coordinates: [0, 0] } }), null)
  assert.deepEqual(issueCoordinates({ latitude: 0, longitude: 0 }), { latitude: 0, longitude: 0 })
  assert.deepEqual(issueCoordinates({ locationGeo: { coordinates: [73.8, 18.5] } }), {
    latitude: 18.5,
    longitude: 73.8,
  })
})

test(
  'static route output has links to real assets and keeps report URLs out of discovery',
  { skip: !built },
  () => {
    const indexable = []
    const sitemap = readFileSync(output('sitemap.xml'), 'utf8')
    const robots = readFileSync(output('robots.txt'), 'utf8')
    for (const [route, page] of Object.entries(pages)) {
      const html = readFileSync(output(routeFile(route)), 'utf8')
      assert.ok(
        html.includes('http-equiv="Content-Security-Policy"') &&
          html.indexOf('Content-Security-Policy') < html.indexOf('<script'),
      )
      assert.ok(html.includes("script-src 'self'") && !html.includes('*.onrender.com'))
      const marker = html.match(/data-prerendered-route="([^"]+)"/)?.[1]
      assert.equal(marker, page.public ? route : undefined)
      const origin = html.match(/name="site-origin" content="([^"]+)"/)?.[1]
      assert.ok(origin && robots.includes(origin + '/sitemap.xml'))
      assert.ok(html.includes('<title>' + page.title + '</title>'), route)
      for (const [, file] of html.matchAll(
        /(?:src|href)="\/(assets\/[^"]+|logo\.webp|social\.png|favicon\.ico)"/g,
      )) {
        assert.ok(existsSync(output(file)), route + ' links to missing file ' + file)
      }
      if (page.public) {
        indexable.push(route)
        assert.ok(sitemap.includes('<loc>' + origin + route + '</loc>'))
        assert.ok(html.includes('rel="canonical" href="' + origin + route + '"'))
        assert.match(html, /<h1\b/)
      } else {
        assert.match(html, /name="robots" content="noindex/)
        assert.doesNotMatch(html, /rel="canonical"/)
      }
    }
    assert.deepEqual(indexable.sort(), ['/', '/analytics', '/issues', '/map'])
    assert.equal(sitemap.match(/<loc>/g)?.length, indexable.length)
  },
)

test('static rewrites exist and serve the report form before the wildcard', () => {
  const blueprint = readFileSync(new URL('../../render.yaml', import.meta.url), 'utf8')
  for (const header of [
    'Strict-Transport-Security',
    'X-Frame-Options',
    'X-Content-Type-Options',
    'Referrer-Policy',
    'Content-Security-Policy',
  ])
    assert.ok(blueprint.includes('name: ' + header))
  assert.ok(blueprint.includes("frame-ancestors 'none'"))
  for (const route of Object.keys(pages)) {
    if (route === '/' || route === '*') continue
    const source = route.replace(':id', '*')
    const rule = 'source: ' + source + '\ndestination: /' + routeFile(route)
    assert.ok(blueprint.replace(/\r?\n +/g, '\n').includes(rule), source)
  }
  assert.ok(blueprint.indexOf('source: /issues/new') < blueprint.indexOf('source: /issues/*'))
})

test('an index fallback only hydrates on its matching route', () => {
  const root = { hasChildNodes: () => true, dataset: { prerenderedRoute: '/' } }
  for (const url of [
    '/issues',
    '/map?status=new',
    '/analytics',
    '/login',
    '/issues/new',
    '/issues/123',
    '/profile',
  ]) {
    const path = new URL(url, 'https://example.test').pathname
    assert.equal(shouldHydrate(root, path), false)
  }
  assert.equal(shouldHydrate(root, '/'), true)
  assert.equal(shouldHydrate({ ...root, hasChildNodes: () => false }, '/'), false)
})
