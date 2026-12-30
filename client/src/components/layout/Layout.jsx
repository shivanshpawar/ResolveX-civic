import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router-dom'
import Navbar from './Navbar'
import { Sidebar, BottomNav } from './Sidebar'
import { usePageMetadata } from '../../hooks/usePageMetadata'

export default function Layout() {
  usePageMetadata()
  const [collapsed, setCollapsed] = useState(false)
  const { pathname, hash } = useLocation()
  const action = useNavigationType()
  const previousPath = useRef(pathname)
  const path = pathname.replace(/\/+$/, '') || '/'
  const showSidebar = !['/', '/login', '/register'].includes(path)
  const margin = showSidebar ? (collapsed ? 'lg:ml-16' : 'lg:ml-56') : ''

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem('rx-sidebar-collapsed') === 'true')
    } catch {
      /* Storage is optional. */
    }
  }, [])
  function toggle() {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem('rx-sidebar-collapsed', String(!collapsed))
    } catch {
      /* Keep the choice for this session. */
    }
  }

  useEffect(() => {
    const changed = previousPath.current !== pathname
    previousPath.current = pathname
    if (changed && !hash && action !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, hash, action])

  return (
    <div className="min-h-screen bg-slate-50 pb-[var(--bottom-bar)]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      <Navbar />
      {showSidebar && <Sidebar collapsed={collapsed} onToggleCollapse={toggle} />}
      <main id="main" tabIndex={-1} className={`min-w-0 scroll-mt-16 ${margin}`}>
        {showSidebar && path !== '/map' ? (
          <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-6 max-w-6xl mx-auto">
            <Outlet />
          </div>
        ) : (
          <Outlet />
        )}
      </main>
      <BottomNav />
    </div>
  )
}
