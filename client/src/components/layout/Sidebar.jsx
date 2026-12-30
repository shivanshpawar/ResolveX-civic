import { NavLink, Link, useLocation } from 'react-router-dom'
import {
  Home,
  List,
  Map,
  PlusCircle,
  Shield,
  BarChart2,
  ChevronLeft,
  ChevronRight,
  Bell,
  User,
} from 'lucide-react'
import useAuthStore from '../../store/authStore'
import useNotifStore from '../../store/notifStore'
import { Avatar } from '../ui/index'
import { cn } from '../../utils/helpers'

function links(staff) {
  return [
    { to: '/', label: 'Home', icon: Home },
    { to: '/issues', label: 'Feed', icon: List },
    staff
      ? { to: '/admin', label: 'Admin', icon: Shield }
      : { to: '/issues/new', label: 'Report', icon: PlusCircle },
    { to: '/map', label: 'Map', icon: Map },
    { to: staff ? '/admin/analytics' : '/analytics', label: 'Analytics', icon: BarChart2 },
  ]
}

export function BottomNav() {
  const staff = useAuthStore((state) => state.isMod())
  const { pathname } = useLocation()
  return (
    <nav
      aria-label="Mobile navigation"
      className="bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white lg:hidden"
    >
      {links(staff).map(({ to, label, icon: Icon }) => {
        const selected =
          to === pathname ||
          (label === 'Feed' && /^\/issues\/(?!new$)/.test(pathname)) ||
          (label === 'Analytics' && pathname === '/analytics')
        return (
          <NavLink
            key={to}
            to={to}
            end
            className={cn(
              'flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] font-semibold',
              selected ? 'text-primary-800' : 'text-slate-600',
            )}
          >
            <span
              className={cn(
                'flex h-7 w-12 items-center justify-center rounded-full',
                selected && 'bg-blue-100',
                label === 'Report' && 'bg-primary-800 text-white',
              )}
            >
              <Icon aria-hidden="true" size={19} />
            </span>
            {label}
          </NavLink>
        )
      })}
    </nav>
  )
}

export function Sidebar({ collapsed, onToggleCollapse }) {
  const { user, isMod } = useAuthStore()
  const unread = useNotifStore((s) => s.unread)
  const items = links(isMod())
    .slice(1)
    .filter((item) => user || item.label !== 'Report')
  if (user)
    items.push(
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/profile', label: 'Profile', icon: User },
    )
  const Toggle = collapsed ? ChevronRight : ChevronLeft
  return (
    <aside
      className={cn(
        'fixed bottom-0 left-0 top-16 z-30 hidden flex-col border-r border-slate-200 bg-white pb-4 lg:flex',
        collapsed ? 'w-16' : 'w-56',
      )}
    >
      <button
        onClick={onToggleCollapse}
        className={cn(
          'my-3 flex items-center rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-100',
          collapsed ? 'self-center' : 'mx-2 justify-between pl-3 pr-1',
        )}
        aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        aria-expanded={!collapsed}
      >
        {!collapsed && <span>Navigation</span>}
        <Toggle aria-hidden="true" className="h-8 w-8 rounded-lg border border-slate-200 p-2" />
      </button>
      <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-2">
        {items.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            aria-label={label}
            title={label}
            className={({ isActive }) =>
              cn(
                'relative flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-semibold',
                collapsed && 'justify-center',
                isActive ? 'bg-primary-800 text-white' : 'text-slate-600 hover:bg-slate-100',
              )
            }
          >
            <Icon size={18} />
            {!collapsed &&
              (label === 'Report' ? 'Report issue' : label === 'Map' ? 'Live map' : label)}
            {label === 'Notifications' && unread > 0 && (
              <span
                className={cn(
                  'rounded-full bg-red-600 text-xs text-white',
                  collapsed ? 'absolute right-1 top-1 h-2 w-2' : 'ml-auto px-2',
                )}
              >
                {!collapsed && unread}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      {user && (
        <Link
          to="/profile"
          className="mx-2 flex items-center justify-center gap-2 rounded-xl bg-slate-50 p-2"
          aria-label="My profile"
        >
          <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user.fullName}</p>
              <p className="text-xs capitalize text-slate-600">{user.role}</p>
            </div>
          )}
        </Link>
      )}
    </aside>
  )
}
