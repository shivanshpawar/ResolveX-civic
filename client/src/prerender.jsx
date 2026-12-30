import { PassThrough } from 'node:stream'
import { text } from 'node:stream/consumers'
import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import AppRoutes from './app/routes/AppRoutes'
import ToastProvider from './components/notifications/ToastProvider'
import { pageTags } from './config/pages'

export function renderHead(page) {
  return renderToStaticMarkup(
    <>
      <title>{page.title}</title>
      {pageTags(page).map((tag) => (
        <meta key={tag.name || tag.property} {...tag} />
      ))}
    </>,
  )
}

// Wait for lazy route modules. Data fetching and session checks only run in the browser.
export function renderPage(path) {
  const output = new PassThrough()
  const stream = renderToPipeableStream(
    <StaticRouter location={path}>
      <ToastProvider />
      <AppRoutes />
    </StaticRouter>,
    {
      onAllReady: () => stream.pipe(output),
      onError: (error) => {
        output.destroy(error)
      },
    },
  )
  return text(output)
}
