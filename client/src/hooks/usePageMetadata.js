import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { pages, pageTags } from '../config/pages'

function setTag(selector, tag, attributes) {
  const element = document.head.querySelector(selector) || document.createElement(tag)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  if (!element.isConnected) document.head.append(element)
}

export function usePageMetadata() {
  const { pathname } = useLocation()
  useEffect(() => {
    const path = pathname.toLowerCase().replace(/\/+$/, '') || '/'
    const page = pages[path] || pages[/^\/issues\/[a-f\d]{24}$/.test(path) ? '/issues/:id' : '*']
    document.title = page.title
    for (const tag of pageTags(page)) {
      const key = tag.name ? 'name' : 'property'
      setTag(`meta[${key}="${tag[key]}"]`, 'meta', tag)
    }

    const origin = document.querySelector('meta[name="site-origin"]')?.content || location.origin
    if (page.public) {
      const url = new URL(path, origin).href
      setTag('link[rel="canonical"]', 'link', { rel: 'canonical', href: url })
      setTag('meta[property="og:url"]', 'meta', { property: 'og:url', content: url })
    } else {
      document.querySelector('link[rel="canonical"]')?.remove()
      document.querySelector('meta[property="og:url"]')?.remove()
    }
  }, [pathname])
}
