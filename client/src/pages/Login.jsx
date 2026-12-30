import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import useAuthStore from '../store/authStore'
import { ErrorAlert, Spinner } from '../components/ui/index'
import { getErr } from '../utils/helpers'
import { toast } from 'react-toastify'
import Logo from '../components/ui/Logo'

export default function Login() {
  const [f, setF] = useState({ email: '', password: '' })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const { login } = useAuthStore()
  const nav = useNavigate()
  const loc = useLocation()
  const from = loc.state?.from?.pathname || '/dashboard'

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const u = await login(f)
      toast.success(`Welcome back, ${u.fullName.split(' ')[0]}!`)
      nav(['admin', 'moderator'].includes(u.role) ? '/admin' : from, { replace: true })
    } catch (e) {
      setErr(getErr(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-[var(--screen)] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm animate-slide-up">
        <div className="text-center mb-7">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary-800 mb-4 shadow-lg overflow-auto">
            <Logo size={48} alt="ResolveX" />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Welcome back
          </h1>
          <p className="text-slate-500 mt-1 text-sm">Sign in to manage your civic issues</p>
        </div>
        <div className="card p-6 sm:p-8 shadow-lg">
          <form onSubmit={submit} className="space-y-4">
            <ErrorAlert message={err} />
            <div className="field">
              <label className="label" htmlFor="email">
                Email address
              </label>
              <input
                id="email"
                type="email"
                className="input"
                placeholder="johndoe@gmail.com"
                value={f.email}
                onChange={(e) => setF({ ...f, email: e.target.value })}
                required
                autoComplete="email"
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="pw">
                Password
              </label>
              <div className="relative">
                <input
                  id="pw"
                  type={show ? 'text' : 'password'}
                  className="input pr-10"
                  placeholder="Your password"
                  value={f.password}
                  onChange={(e) => setF({ ...f, password: e.target.value })}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="absolute right-0 top-1/2 -translate-y-1/2 grid h-10 w-10 place-items-center rounded-lg text-slate-600 hover:text-primary-800"
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              aria-label="Log in"
              className="btn-primary btn w-full btn-lg mt-1"
              disabled={busy}
            >
              {busy ? <Spinner size="sm" /> : 'Log in'}
            </button>
          </form>
          <p className="text-center text-sm text-slate-500 mt-5">
            Don't have an account?{' '}
            <Link
              to="/register"
              state={loc.state}
              className="font-semibold text-primary-800 hover:underline"
            >
              create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
