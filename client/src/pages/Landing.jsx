import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  MapPin,
  ArrowRight,
  CheckCircle,
  Clock,
  Users,
  Zap,
  Shield,
  Globe,
  ChevronRight,
} from 'lucide-react'
import useAuthStore from '../store/authStore'
import { analyticsApi } from '../api/index'
import Logo from '../components/ui/Logo'

const HOW = [
  {
    n: '01',
    icon: MapPin,
    title: 'Snap & Share',
    desc: 'See a pothole, leak, or broken streetlight? Take a quick picture, tell us where it is, and hit submit. It only takes a minute.',
  },
  {
    n: '02',
    icon: Clock,
    title: 'Stay in the Loop',
    desc: 'Moderators review your report. Check its status and discuss updates with people in your neighborhood.',
  },
  {
    n: '03',
    icon: CheckCircle,
    title: 'See the Fix',
    desc: 'Get an alert the moment the job is done. Your neighborhood gets a little bit better, and you made it happen!',
  },
]
const FEATS = [
  {
    icon: Zap,
    t: 'Instant Updates',
    d: 'See progress instantly. No waiting or wondering—watch your report move forward step-by-step.',
  },
  {
    icon: Shield,
    t: 'Resolution history',
    d: 'See when a moderator marks an issue as resolved and check the report for updates.',
  },
  {
    icon: Globe,
    t: 'Live map',
    d: 'Explore nearby reports and filter pins by category or status.',
  },
  {
    icon: Users,
    t: 'Community Power',
    d: 'Upvote local issues and share helpful details in the discussion.',
  },
]

function CommunityStats() {
  const [stats, setStats] = useState(null)
  useEffect(() => {
    analyticsApi
      .summary()
      .then((r) => setStats(r.data.data))
      .catch(() => setStats({}))
  }, [])

  return (
    <div className="mt-10 grid grid-cols-3 gap-3 sm:gap-12" aria-busy={!stats}>
      {[
        { l: 'Total Issues', v: stats?.totalIssues },
        { l: 'Active Issues', v: stats?.openIssues },
        { l: 'Resolved', v: stats?.resolvedIssues },
      ].map((s) => (
        <div key={s.l}>
          <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums">
            {s.v?.toLocaleString() ?? '—'}
          </p>
          <p className="text-sm text-blue-200 mt-0.5">{s.l}</p>
        </div>
      ))}
    </div>
  )
}

export default function Landing() {
  const user = useAuthStore((state) => state.user)
  const staff = useAuthStore((state) => state.isMod())
  return (
    <div className="min-h-screen bg-white">
      {/* Hero */}
      <section className="landing-screen landing-hero relative items-center overflow-hidden bg-gradient-to-br from-primary-950 via-primary-800 to-primary-700 text-white ">
        <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center px-5 py-12 text-center sm:px-8 sm:py-16">
          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium mb-6">
            <span className="h-2 w-2 bg-emerald-400 rounded-full animate-pulse flex-shrink-0" />
            Civic platform for better communities
          </div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.08] tracking-tight mb-5">
            Your city, <span className="block sm:inline text-blue-300">your voice.</span>
          </h1>
          <p className="text-base sm:text-lg text-blue-100 leading-relaxed mb-8 max-w-xl mx-auto">
            Report potholes, broken lights and drainage problems. See nearby reports on the live map
            and follow each repair.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              to={staff ? '/admin' : '/issues/new'}
              className="btn btn-lg bg-white text-primary-800 hover:bg-blue-50 font-bold shadow-lg"
            >
              <MapPin className="h-4 w-4" /> {staff ? 'Review reports' : 'Report an Issue'}
            </Link>
            <Link
              to="/issues"
              className="btn btn-lg border border-white/25 text-white hover:bg-white/10"
            >
              Browse Issues <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <Link
            to="/map"
            className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-100 hover:underline"
          >
            Explore the live map <ArrowRight size={16} />
          </Link>
          <CommunityStats />
        </div>
      </section>

      {/* How it works */}
      <section
        id="how-it-works"
        className="w-full max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-24 landing-screen"
      >
        <div className="text-center mb-12">
          <p className="text-xs font-bold text-primary-800 uppercase tracking-widest mb-2">
            Simple Process
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-slate-900">
            How ResolveX Works
          </h2>
        </div>
        <div className="grid sm:grid-cols-3 gap-6">
          {HOW.map((s) => (
            <div key={s.n} className="card p-6 hover:shadow-md transition-shadow">
              <div className="flex items-start gap-3 mb-4">
                <div className="h-11 w-11 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0">
                  <s.icon className="h-5 w-5 text-primary-800" />
                </div>
                <span className="font-display text-5xl font-bold text-slate-500 leading-none mt-1">
                  {s.n}
                </span>
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 mb-1.5">{s.title}</h3>
              <p className="text-sm text-slate-500 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section id="features" className="bg-slate-50 border-y border-slate-200 landing-screen">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 py-16 sm:py-24">
          <div className="text-center mb-12">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-slate-900">
              What you can do with ResolveX
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {FEATS.map((f) => (
              <div key={f.t} className="card p-5 hover:shadow-md transition-shadow">
                <div className="h-10 w-10 rounded-lg bg-primary-800 flex items-center justify-center mb-4">
                  <f.icon className="h-5 w-5 text-white" />
                </div>
                <h3 className="font-display font-bold text-slate-900 text-sm mb-1">{f.t}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section
        id="get-started"
        className="max-w-2xl mx-auto px-5 py-20 sm:py-28 text-center landing-screen"
      >
        <h2 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 mb-4">
          See a problem? Report it now.
        </h2>
        <p className="text-slate-500 mb-8 text-sm sm:text-base">
          {user
            ? 'Explore the latest reports in your community.'
            : 'Create an account to report an issue and get updates on its progress.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to={user ? (staff ? '/admin' : '/issues/new') : '/register'}
            className="btn-primary btn btn-lg"
          >
            {user ? (staff ? 'Review reports' : 'Report an issue') : 'Create Free Account'}{' '}
            <ChevronRight className="h-4 w-4" />
          </Link>
          <Link to="/issues" className="btn-secondary btn btn-lg">
            Explore Issues
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-5xl mx-auto px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="h-6 w-6 rounded bg-primary-800 flex items-center overflow-auto justify-center">
              <Logo size={24} loading="lazy" />
            </div>
            <span className="font-display font-bold text-primary-800">ResolveX</span>
          </div>
          <p className="text-xs text-slate-600">© ResolveX – Public Civic Issue Platform</p>
          <div className="flex gap-4 text-xs text-slate-600">
            <Link to="/issues" className="hover:text-primary-800">
              Browse
            </Link>
            <Link to="/analytics" className="hover:text-primary-800">
              Analytics
            </Link>
            <Link to={user ? '/profile' : '/register'} className="hover:text-primary-800">
              {user ? 'Profile' : 'Register'}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
