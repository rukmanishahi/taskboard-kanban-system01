'use client'

import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, Sparkles } from 'lucide-react'
import { apiRequest, type User } from '@/lib/taskboard-client'

type AuthScreenProps = { onSignedIn: (user: User) => void }

export function AuthScreen({ onSignedIn }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('riley@taskboard.dev')
  const [password, setPassword] = useState('taskboard123')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await apiRequest<{ user: User; token: string }>(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      })
      onSignedIn(result.user)
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const registering = mode === 'register'

  return (
    <main className="auth-screen">
      <div className="auth-art auth-art-yellow" aria-hidden="true" />
      <div className="auth-art auth-art-blue" aria-hidden="true" />
      <div className="auth-art auth-art-pink" aria-hidden="true" />
      <div className="auth-badge"><Sparkles size={19} /><span>a little progress, a lot of joy</span></div>
      <section className="auth-content">
        <a className="brand-lockup" href="#home" aria-label="TaskBoard home"><span className="brand-mark"><Check size={18} strokeWidth={3} /></span> taskboard</a>
        <div className="auth-copy">
          <p className="eyebrow">YOUR VERY OWN LITTLE WORKSPACE</p>
          <h1>Get things done,<br /><em>your way.</em></h1>
          <p className="auth-subtitle">A soft place to land your ideas, keep the good stuff moving, and make room for what&apos;s next.</p>
        </div>
        <div className="auth-card">
          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={!registering} className={!registering ? 'selected' : ''} onClick={() => { setMode('login'); setError('') }}>Log in</button>
            <button type="button" role="tab" aria-selected={registering} className={registering ? 'selected' : ''} onClick={() => { setMode('register'); setError('') }}>Create account</button>
          </div>
          <form className="auth-form" onSubmit={submit}>
            {registering && <label>Your name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="What should we call you?" required maxLength={80} /></label>}
            <label>Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required maxLength={254} /></label>
            <label>Password<input type="password" autoComplete={registering ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={registering ? 'At least 8 characters' : 'Your password'} required minLength={registering ? 8 : undefined} maxLength={128} /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-dark auth-submit" type="submit" disabled={busy}>
              {busy ? 'One sec…' : registering ? 'Create my space' : 'Start'} <ArrowRight size={18} />
            </button>
          </form>
          {!registering && <button type="button" className="demo-hint" onClick={() => { setEmail('riley@taskboard.dev'); setPassword('taskboard123') }}>Try the sample workspace <span>riley@taskboard.dev · taskboard123</span></button>}
        </div>
        <p className="auth-footnote">Made for the small wins and the big ideas.</p>
      </section>
      <div className="auth-note" aria-hidden="true"><span>one thing<br />at a time</span><span className="note-spark">✳</span></div>
    </main>
  )
}
