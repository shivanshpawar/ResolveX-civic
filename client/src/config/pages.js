// This list drives both the production HTML and client-side navigation.
export const pages = {
  '/': {
    title: 'ResolveX | Report and Track Civic Issues',
    description:
      'Report potholes, broken streetlights and drainage problems on a map. Follow repairs and see how your community resolves local issues with ResolveX.',
    public: true,
  },
  '/issues': {
    module: 'src/pages/IssuesPage.jsx',
    title: 'Browse Local Civic Issues | ResolveX',
    description:
      'Search community reports by category and status, see which problems need attention and follow progress on public repairs.',
    public: true,
  },
  '/map': {
    module: 'src/pages/MapPage.jsx',
    title: 'Live Civic Complaint Map | ResolveX',
    description:
      'Explore local civic reports on a live map. Filter complaints by category or status and open each report to follow its progress.',
    public: true,
  },
  '/analytics': {
    module: 'src/pages/AnalyticsPage.jsx',
    title: 'Civic Issue Trends and Resolution Rates | ResolveX',
    description:
      'Explore trends in civic reports, open and resolved issues, community priorities and average resolution times by category.',
    public: true,
  },
  '/login': { title: 'Log In | ResolveX' },
  '/register': { title: 'Create an Account | ResolveX' },
  '/issues/new': { title: 'Report a Civic Issue | ResolveX' },
  '/issues/:id': { title: 'Civic Issue Details | ResolveX' },
  '/dashboard': { title: 'Dashboard | ResolveX' },
  '/profile': { title: 'Your Profile | ResolveX' },
  '/notifications': { title: 'Notifications | ResolveX' },
  '/admin': { title: 'Moderation | ResolveX' },
  '/admin/analytics': { title: 'Admin Analytics | ResolveX' },
  '*': { title: 'Page Not Found | ResolveX' },
}

export function pageTags(page) {
  const description = page.description || 'Manage civic issue reports and updates on ResolveX.'
  return [
    { name: 'description', content: description },
    { name: 'robots', content: page.public ? 'index, follow' : 'noindex, follow' },
    { property: 'og:title', content: page.title },
    { property: 'og:description', content: description },
    { name: 'twitter:title', content: page.title },
    { name: 'twitter:description', content: description },
  ]
}

export function routeFile(route) {
  if (route === '/') return 'index.html'
  if (route === '*') return '404.html'
  if (route === '/issues/:id') return 'app.html'
  return route.slice(1).replaceAll('/', '-') + '.html'
}
