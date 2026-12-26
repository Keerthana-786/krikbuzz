import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Button, ErrorBanner, PageFrame, Tabs, usePage } from '../components/UI'

export function AuthPage() {
  usePage('auth', 'Sign in')
  const { state } = useLocation()
  const { user, login, signup } = useAuth()
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ username: '', email: '', password: '' })
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (user) return <Navigate to={state?.from || '/'} replace />

  const joining = mode === 'signup'
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (joining) await signup(form.username.trim(), form.email.trim(), form.password)
      else await login(form.email.trim(), form.password)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <PageFrame title={joining ? 'Join the crowd' : 'Welcome back'} lead="An account lets you predict overs, chat with fans and question the match.">
      <section className="panel max-w-md overflow-hidden">
        <Tabs label="Account" className="border-b border-line px-1" value={mode} onChange={(m) => (setMode(m), setError(''))} tabs={[['login', 'Sign in'], ['signup', 'Create account']]} />
        <form onSubmit={submit} className="space-y-4 p-4">
          {error && <ErrorBanner message={error} />}
          {joining && (
            <label className="block">
              <span className="mb-1 block text-[15px] font-medium">Username</span>
              <input className="field" required minLength={3} maxLength={30} pattern="\w{3,30}" title="3 to 30 letters, numbers or underscores" autoComplete="username" value={form.username} onChange={set('username')} />
              <span className="mt-1 block text-sm text-muted">3 to 30 letters, numbers or underscores. Other fans will see it.</span>
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-[15px] font-medium">Email</span>
            <input className="field" type="email" required autoComplete="email" value={form.email} onChange={set('email')} />
          </label>
          <div>
            <label htmlFor="pw" className="mb-1 block text-[15px] font-medium">Password</label>
            <div className="relative">
              <input id="pw" className="field pr-12" type={show ? 'text' : 'password'} required minLength={8} autoComplete={joining ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} />
              <button type="button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((v) => !v)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink">
                {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </div>
            {joining && <span className="mt-1 block text-sm text-muted">At least 8 characters.</span>}
          </div>
          <Button type="submit" kind="gold" size="lg" className="w-full" disabled={busy}>
            {busy ? (joining ? 'Creating account' : 'Signing in') : joining ? 'Create account' : 'Sign in'}
          </Button>
        </form>
      </section>
    </PageFrame>
  )
}
