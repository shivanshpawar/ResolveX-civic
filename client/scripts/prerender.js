import { readFile, writeFile } from 'node:fs/promises'
import { build, loadEnv } from 'vite'
import process from 'node:process'
import sharp from 'sharp'
import { pages, routeFile } from '../src/config/pages.js'

// Keep the temporary Node bundle out of the published client assets.
await build({
  build: { ssr: 'src/prerender.jsx', outDir: 'node_modules/.cache/resolvex', copyPublicDir: false },
})
const { renderHead, renderPage } = await import('../node_modules/.cache/resolvex/prerender.js')
const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8'))
const routes = {}
for (const [path, page] of Object.entries(pages)) {
  const files = new Set()
  function include(id) {
    const asset = manifest[id]
    if (
      id === 'index.html' ||
      manifest['index.html'].imports?.includes(id) ||
      files.has(asset.file)
    )
      return
    files.add(asset.file)
    for (const chunk of asset.imports || []) include(chunk)
    for (const css of asset.css || []) files.add(css)
  }
  if (page.module) include(page.module)
  if (path === '/map') {
    include('src/components/issues/ComplaintMap.jsx')
    include('src/socket/index.js')
  }
  let preload = [...files]
    .map((file) =>
      file.endsWith('.css')
        ? '<link rel="stylesheet" crossorigin href="/' + file + '">'
        : '<link rel="modulepreload" crossorigin href="/' + file + '">',
    )
    .join('')
  if (path === '/map') preload += '<link rel="preconnect" href="https://tile.openstreetmap.org">'
  routes[path] = {
    public: Boolean(page.public),
    head: renderHead(page) + preload,
    body: page.public ? await renderPage(path) : '',
  }
}
// Render's static site serves real HTML for the four public pages and a noindex shell elsewhere.
const env = loadEnv('production', process.cwd(), '')
const site = (env.SITE_URL || env.RENDER_EXTERNAL_URL || 'http://localhost:5173').replace(/\/$/, '')
const origin = new URL(site)
if (
  site !== origin.origin ||
  !['http:', 'https:'].includes(origin.protocol) ||
  (env.RENDER && origin.protocol !== 'https:')
)
  throw new Error('Invalid public site origin')
const apiOrigin = env.VITE_API_BASE_URL?.startsWith('https://')
  ? new URL(env.VITE_API_BASE_URL).origin
  : site
// Keep a restrictive fallback even when the static host hasn't installed the response headers.
const socketOrigin = new URL(env.VITE_SOCKET_URL || apiOrigin).origin
const connections = new Set([
  "'self'",
  apiOrigin,
  socketOrigin,
  socketOrigin.replace(/^http/, 'ws'),
])
const policy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://ik.imagekit.io https://tile.openstreetmap.org",
  'connect-src ' + [...connections].join(' '),
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')
const template = (await readFile('dist/index.html', 'utf8')).replace(
  '<head>',
  () =>
    '<head><meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '"><meta name="referrer" content="strict-origin-when-cross-origin">',
)
const urls = []
for (const [route, page] of Object.entries(routes)) {
  const file = routeFile(route)
  let head = page.head + '<meta name="site-origin" content="' + site + '">'
  if (apiOrigin !== site) head += '<link rel="preconnect" href="' + apiOrigin + '">'
  head +=
    '<meta property="og:image" content="' +
    site +
    '/social.png"><meta name="twitter:image" content="' +
    site +
    '/social.png"><link rel="apple-touch-icon" href="/social.png">'
  if (page.public) {
    const url = site + route
    urls.push(url)
    head +=
      '<link rel="canonical" href="' + url + '"><meta property="og:url" content="' + url + '">'
  }
  if (route === '/')
    head +=
      '<script type="application/ld+json">' +
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'ResolveX',
        url: site + '/',
      }) +
      '</script>'
  const html = template
    .replace(/<title>.*?<\/title>/, () => head)
    .replace('<div id="root"></div>', () =>
      page.public
        ? '<div id="root" data-prerendered-route="' + route + '">' + page.body + '</div>'
        : '<div id="root"></div>',
    )
  await writeFile('dist/' + file, html)
}
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + site + '/sitemap.xml\n')
await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.map((url) => '<url><loc>' + url + '</loc></url>').join('') +
    '</urlset>',
)

// Keep the full-resolution artwork out of browser memory, including on high-DPI screens.
const logo = sharp('src/assets/Logo.avif')
await logo.clone().resize(144).webp({ lossless: true }).toFile('dist/logo.webp')
await logo.resize(512).png({ palette: true }).toFile('dist/social.png')
