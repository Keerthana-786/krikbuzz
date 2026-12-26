import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellOff, BellRing, Download, Share } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useMatch } from '../context/MatchContext'
import { syncTime } from '../lib/offlineStore'
import { disableAlerts, enableAlerts, install, isIOS, syncAlerts, usePwa } from '../lib/pwa'
import { Button, cx } from './UI'

/** Keeps this browser's alert subscription current and follows clicks on notifications. Renders nothing. */
export function AppLifecycle() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  useEffect(() => {
    if (loading) return
    syncAlerts()
    window.addEventListener('online', syncAlerts)
    return () => window.removeEventListener('online', syncAlerts)
  }, [loading, user?.id])
  useEffect(() => {
    const sw = navigator.serviceWorker
    if (!sw) return
    const onMessage = ({ data }) => data?.type === 'open' && /^\/(?!\/)/.test(data.path) && navigate(data.path)
    sw.addEventListener('message', onMessage)
    return () => sw.removeEventListener('message', onMessage)
  }, [navigate])
  return null
}

const ALERT_TEXT = {
  checking: 'Checking this browser.',
  on: 'You get a notification for every wicket in the live demo match.',
  off: 'Get a notification for every wicket in the live demo match, even with the app closed.',
  denied: 'Notifications are blocked for this site. Allow them in your browser’s site settings, then come back here.',
  unsupported: 'This browser does not support push notifications.',
  'needs-install': 'On iPhone and iPad, add BOUNDARYVERSE to your Home Screen first, then turn on alerts from there.',
  'server-off': 'Wicket alerts are not set up on this server.',
}

export function WicketAlerts() {
  const { alerts, busy, slow, error } = usePwa()
  const { online } = useMatch()
  const on = alerts === 'on'
  return (
    <div>
      <h3 className="text-lg font-semibold">Wicket alerts</h3>
      <p className="mt-0.5 text-[15px] text-muted">{ALERT_TEXT[alerts]}</p>
      {(on || alerts === 'off') && (
        <Button className="mt-2.5" kind={on ? 'quiet' : 'gold'} disabled={busy || (!on && !online)} onClick={on ? disableAlerts : enableAlerts}>
          {on ? <BellOff className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
          {busy ? 'One moment' : on ? 'Turn off wicket alerts' : 'Turn on wicket alerts'}
        </Button>
      )}
      <p role="status" className={cx('mt-1.5 text-sm empty:hidden', error ? 'text-wicket' : 'text-muted')}>
        {error || (slow && 'Your browser is registering for notifications. The first time can take up to a minute.')}
      </p>
    </div>
  )
}

/** One-tap version for the live page. Anything needing an explanation is left to the settings panel. */
export function WicketAlertButton() {
  const { alerts, busy, slow } = usePwa()
  const { online } = useMatch()
  if (alerts !== 'on' && alerts !== 'off') return null
  const on = alerts === 'on'
  const Icon = on ? BellRing : Bell
  return (
    <button type="button" aria-label="Wicket alerts" title="Wicket alerts" aria-pressed={on} disabled={busy || (!on && !online)} onClick={on ? disableAlerts : enableAlerts} className={cx('panel inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium disabled:opacity-45', on && 'text-gold')}>
      <Icon className="size-4" aria-hidden />
      <span className="hidden sm:inline">{slow ? 'Registering' : `Wicket alerts${on ? ' on' : ''}`}</span>
    </button>
  )
}

export function InstallApp() {
  const { canInstall, installed } = usePwa()
  return (
    <div>
      <h3 className="text-lg font-semibold">Install the app</h3>
      {installed ? (
        <p className="mt-0.5 text-[15px] text-muted">BOUNDARYVERSE is installed on this device.</p>
      ) : canInstall ? (
        <>
          <p className="mt-0.5 text-[15px] text-muted">Opens in its own window and keeps the last scorecard for when you have no signal.</p>
          <Button className="mt-2.5" onClick={install}>
            <Download className="size-4" aria-hidden /> Install BOUNDARYVERSE
          </Button>
        </>
      ) : (
        <p className="mt-0.5 text-[15px] text-muted">
          {isIOS ? <>In Safari, tap Share <Share className="inline size-4 align-[-2px]" aria-hidden /> and then Add to Home Screen.</> : 'If your browser supports it, choose Install in its menu.'}
        </p>
      )}
    </div>
  )
}

/** Shown on every page whenever the score on screen is a saved one. */
export function OfflineBar({ className }) {
  const { offline, online, syncedAt, detail } = useMatch()
  if (!offline) return null
  return (
    <p role="status" className={cx('flex min-h-[var(--bar)] flex-wrap content-center items-center justify-center gap-x-2 bg-gold px-3 text-center text-[13px] leading-tight font-semibold text-gold-deep sm:text-sm', className)}>
      <span>{online ? 'No answer from the match server' : 'Offline'} – {detail ? 'Showing last synchronized score.' : 'No score is saved on this device yet.'}</span>
      {detail && syncedAt && <span className="font-medium">Last synced {syncTime(syncedAt)}</span>}
    </p>
  )
}
