import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, ChevronUp, Crosshair, Maximize, Minimize, Pause, Play, Sparkles } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useGraphics } from '../context/GraphicsContext'
import { useLiveDetail, useMatch } from '../context/MatchContext'
import { WicketAlertButton } from '../components/AppControls'
import { MomentBanner, ScoreBug, useThisOver } from '../components/Scoreboard'
import { BallPill, Button, ConnectionPill, DataTable, EmptyState, ErrorBanner, LoadingState, MatchSelector, Tabs, cx, usePage } from '../components/UI'
import { CAMERA_MODES } from '../world/cameras'
import { useWorld, world } from '../world/worldStore'

const FEED_PAGE = 40

function Commentary() {
  const { balls, overNotes } = useMatch()
  const [shown, setShown] = useState(FEED_PAGE)
  if (!balls.length) return <EmptyState title="Waiting for the first ball" description="Deliveries appear here and on the pitch as soon as play begins." />
  const notes = new Map(overNotes.map((n) => [`${n.innings}-${n.over}`, n.text]))
  const recent = balls.slice(-shown).reverse()
  return (
    <>
      <ol>
        {recent.map((b, i) => {
          const newer = recent[i - 1]
          const overEnd = newer && (newer.over !== b.over || newer.innings_number !== b.innings_number)
          const note = (overEnd || !newer) && notes.get(`${b.innings_number}-${b.over}`)
          return (
            <li key={b.seq}>
              {note && (
                <div className="border-b border-line bg-gold/10 px-4 py-3">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-gold">
                    <Sparkles className="size-4" aria-hidden /> AI summary, over {b.over}
                  </p>
                  <p className="mt-1 text-[15px]">{note}</p>
                </div>
              )}
              <div className="flex gap-3 border-b border-line/60 px-4 py-2.5">
                <BallPill label={b.label} size="sm" />
                <div className="min-w-0">
                  <p className="text-[15px] leading-snug">{b.commentary}</p>
                  {b.ai_commentary && (
                    <p className="mt-1 flex gap-1.5 text-[15px] leading-snug text-gold">
                      <Sparkles className="mt-0.5 size-4 shrink-0" aria-label="AI commentary" />
                      {b.ai_commentary}
                    </p>
                  )}
                  <p className="mt-0.5 text-sm text-muted">
                    Innings {b.innings_number}, over {b.over}
                  </p>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      {shown < balls.length && (
        <div className="p-3 text-center">
          <Button size="sm" onClick={() => setShown((n) => n + FEED_PAGE)}>
            Show earlier balls
          </Button>
        </div>
      )}
    </>
  )
}

function InningsPicker({ value, onChange }) {
  const { detail } = useMatch()
  if (detail.innings.length < 2) return null
  return <Tabs label="Innings" className="border-b border-line px-2" value={value} onChange={onChange} tabs={detail.innings.map((i) => [i.number, `${i.batting_team_short} innings`])} />
}

function Scorecard({ inn }) {
  return (
    <>
      <DataTable
        caption={`${inn.batting_team} batting`}
        head={['Batter', 'R', 'B', '4s', '6s', 'SR']}
        rows={inn.batting.map((p) => ({
          key: p.player_id,
          active: !p.out && inn.score.complete === false,
          cells: [<>{p.name}<span className="block text-sm font-normal text-muted">{p.status}</span></>, p.runs, p.balls, p.fours, p.sixes, p.strike_rate.toFixed(1)],
        }))}
      />
      <p className="border-y border-line px-4 py-2 text-[15px] text-muted">
        Extras {inn.extras.total} (wides {inn.extras.wides}, no-balls {inn.extras.noballs})
      </p>
      <DataTable
        caption={`${inn.bowling_team} bowling`}
        head={['Bowler', 'O', 'R', 'W', 'Econ']}
        rows={inn.bowling.map((p) => ({ key: p.player_id, cells: [p.name, p.overs, p.runs, p.wickets, p.economy.toFixed(2)] }))}
      />
      {inn.fall_of_wickets.length > 0 && (
        <div className="border-t border-line px-4 py-3">
          <h3 className="text-lg font-semibold">Fall of wickets</h3>
          <ul className="mt-1 space-y-0.5 text-[15px]">
            {inn.fall_of_wickets.map((f) => (
              <li key={f.wicket}>
                <span className="num text-lg font-semibold">{f.runs}/{f.wicket}</span> {f.batter}, {f.over} overs
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function Overs({ inn }) {
  if (!inn.overs_breakdown.length) return <EmptyState title="No overs bowled yet" />
  return (
    <ol>
      {[...inn.overs_breakdown].reverse().map((o) => (
        <li key={o.over} className="border-b border-line/60 px-4 py-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-semibold">
              Over {o.over}
              {!o.complete && !inn.score.complete && <span className="ml-2 text-sm font-medium text-gold">in progress</span>}
            </span>
            <span className="num text-lg">
              {o.runs} runs{o.wickets ? `, ${o.wickets} wkt` : ''}, {o.cumulative_runs}/{o.cumulative_wickets}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {o.deliveries.map((l, i) => (
              <BallPill key={i} label={l} size="sm" />
            ))}
          </div>
        </li>
      ))}
    </ol>
  )
}

function Crease() {
  const { detail: d } = useMatch()
  const over = useThisOver()
  const stand = d.innings.at(-1)?.partnerships.find((p) => p.unbroken)
  return (
    <div className="text-[15px]">
      <ul>
        {d.current_batsmen.map((b) => (
          <li key={b.player_id} className="flex items-baseline justify-between gap-3 border-b border-line/60 px-4 py-2.5">
            <span className="min-w-0 truncate">
              {b.name}
              {b.role === 'striker' && <span className="ml-1.5 text-sm font-semibold text-gold">on strike</span>}
            </span>
            <span className="num shrink-0 text-xl font-semibold">
              {b.runs} <span className="text-base font-medium text-muted">({b.balls})</span>
            </span>
          </li>
        ))}
        {d.current_bowler && (
          <li className="flex items-baseline justify-between gap-3 px-4 py-2.5">
            <span className="min-w-0 truncate">
              {d.current_bowler.name} <span className="text-sm text-muted">bowling</span>
            </span>
            <span className="num shrink-0 text-xl font-semibold">
              {d.current_bowler.wickets}/{d.current_bowler.runs} <span className="text-base font-medium text-muted">({d.current_bowler.overs})</span>
            </span>
          </li>
        )}
      </ul>
      <div className="flex items-center gap-1.5 border-t border-line px-4 py-2.5 sm:hidden" aria-label="This over">
        {over.map((b) => <BallPill key={b.seq} label={b.label} size="sm" />)}
      </div>
      {stand && (
        <p className="border-t border-line px-4 py-2.5 text-muted">
          Partnership {stand.runs} off {stand.balls}
        </p>
      )}
    </div>
  )
}

function AdminControls() {
  const { user } = useAuth()
  const { detail, matchRef, reload, refreshDetail, setNotice, offline } = useMatch()
  const [busy, setBusy] = useState(false)
  if (user?.role !== 'admin' || (detail.status === 'completed' && matchRef !== 'demo')) return null
  const act = async () => {
    setBusy(true)
    try {
      if (detail.simulating) await api.pause(detail.id)
      else await api.simulate(matchRef)
      setNotice(detail.simulating ? 'Simulator paused.' : 'Simulator running.')
      // Starting a finished demo opens a new match, which needs a fresh snapshot
      await (detail.status === 'completed' ? reload() : refreshDetail())
    } catch (e) {
      setNotice(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button size="sm" className="!bg-panel/90" disabled={busy || offline} onClick={act}>
      {detail.simulating ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
      {detail.simulating ? 'Pause simulator' : 'Start simulator'}
    </Button>
  )
}

function CameraBar() {
  const { config } = useGraphics()
  const mode = useWorld((s) => s.camera)
  const immersive = useWorld((s) => s.immersive)
  const pick = (camera) => world.set({ camera, cameraNonce: world.get().cameraNonce + 1 })

  const toggle = async () => {
    const next = !immersive
    world.set({ immersive: next })
    try {
      // Not available on iPhone; hiding the page chrome still gives a full-screen stadium there
      if (next) await document.documentElement.requestFullscreen?.()
      else if (document.fullscreenElement) await document.exitFullscreen()
    } catch {
      /* the browser declined full screen; immersive mode still works */
    }
  }
  useEffect(() => {
    const onChange = () => !document.fullscreenElement && world.set({ immersive: false })
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      world.set({ immersive: false })
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])

  return (
    <div className="panel flex max-w-full items-center gap-1 p-1">
      {config.use3D && (
        <>
          <div role="group" aria-label="Camera" className="scroll-x flex min-w-0 gap-1">
            {Object.entries(CAMERA_MODES).map(([key, m]) => (
              <button key={key} type="button" aria-pressed={mode === key} onClick={() => pick(key)} className={cx('min-h-10 shrink-0 rounded-md px-3 text-sm font-semibold transition-colors', mode === key ? 'bg-ink text-night' : 'text-muted hover:text-ink')}>
                {m.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => pick(mode)} aria-label="Reset camera" title="Reset camera" className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:text-ink">
            <Crosshair className="size-5" />
          </button>
        </>
      )}
      <button type="button" onClick={toggle} aria-pressed={immersive} aria-label={immersive ? 'Exit full stadium' : 'Full stadium'} title={immersive ? 'Exit full stadium' : 'Full stadium'} className="grid size-10 shrink-0 place-items-center rounded-md text-gold">
        {immersive ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
      </button>
    </div>
  )
}

export function LiveMatchPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { config } = useGraphics()
  const { detail, matchRef, setMatchRef, loading, error, reload, notice, balls } = useMatch()
  const immersive = useWorld((s) => s.immersive)
  const [tab, setTab] = useState('commentary')
  const [open, setOpen] = useState(() => window.innerWidth >= 1024)
  const [pickedInnings, setPickedInnings] = useState(null)
  usePage('live', detail ? `${detail.team_a_short} v ${detail.team_b_short}` : 'Live match')
  useLiveDetail(open)
  useEffect(() => world.set({ sheet: open }), [open])

  useEffect(() => {
    setMatchRef((id || 'demo').toLowerCase())
    setPickedInnings(null)
  }, [id, setMatchRef])

  const stale = matchRef !== (id || 'demo').toLowerCase()
  if ((loading || stale) && !error) return <div className="relative z-10 pt-[40svh]"><LoadingState label="Taking your seat" /></div>
  if (!detail || error)
    return (
      <div className="stage relative z-10 mx-auto max-w-lg px-4 pt-[30svh]">
        <ErrorBanner message={error || 'This match could not be loaded.'} onRetry={reload} />
        <Button className="mt-3" onClick={() => navigate('/match/demo')}>Open the live demo</Button>
      </div>
    )

  const inn = detail.innings.find((i) => i.number === pickedInnings) || detail.innings.at(-1)
  const lastBall = balls.at(-1)
  const tabs = [['commentary', 'Ball by ball'], ['crease', 'At the crease'], ['scorecard', 'Scorecard'], ['overs', 'Overs']]

  return (
    <div className="stage fixed inset-0 z-10 overflow-hidden">
      <MomentBanner />
      <p className="sr-only" aria-live="polite">
        {lastBall && `${lastBall.commentary}. ${detail.batting_team} ${detail.score.runs} for ${detail.score.wickets}`}
      </p>

      {!immersive && (
        <div className="absolute inset-x-3 top-[calc(var(--nav)+.6rem)] flex flex-wrap items-center gap-2 sm:inset-x-6 lg:inset-x-8">
          <MatchSelector onChange={(slug) => navigate(`/match/${slug}`)} />
          <ConnectionPill />
          <WicketAlertButton />
          <AdminControls />
        </div>
      )}
      <AnimatePresence>
        {notice && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status" className="panel absolute inset-x-3 top-[calc(var(--nav)+3.8rem)] mx-auto max-w-lg px-4 py-2.5 text-center text-[15px] font-medium">
            {notice}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Crease panel, always open beside the pitch on large screens */}
      {!immersive && (
        <aside aria-label="At the crease" className="panel absolute top-[calc(var(--nav)+4.4rem)] left-8 hidden w-72 xl:block">
          <h2 className="border-b border-line px-4 py-2.5 text-lg font-semibold">At the crease</h2>
          <Crease />
        </aside>
      )}

      <div className={cx('pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 short:flex-row-reverse short:items-end px-3 pb-[calc(var(--tabs)+.6rem)] sm:px-6 lg:pl-8 lg:pb-6', !immersive && 'lg:right-[23rem] xl:right-[25rem]')}>
        <div className="flex min-w-0 justify-center short:flex-1">
          <CameraBar />
        </div>
        <ScoreBug className="mx-auto w-full max-w-3xl short:max-w-96" />

        {/* Phones and tablets: a sheet that opens over the ground */}
        {!immersive && (
          <section aria-label="Match details" className="panel overflow-hidden !bg-panel/92 lg:hidden short:hidden">
            <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 w-full items-center justify-between px-4 text-[15px] font-semibold">
              {open ? 'Hide details' : 'Commentary and scorecard'}
              {open ? <ChevronDown className="size-5 text-muted" aria-hidden /> : <ChevronUp className="size-5 text-muted" aria-hidden />}
            </button>
            {open && <Details {...{ tabs, tab, setTab, inn, setPickedInnings }} className="h-[36svh]" />}
          </section>
        )}
      </div>

      {/* Desktop, and phones held sideways: a collapsible side panel */}
      {!immersive && (
        <section aria-label="Match details" className={cx('panel absolute right-8 top-[calc(var(--nav)+.6rem)] hidden w-[21rem] flex-col overflow-hidden xl:w-[23rem] lg:flex short:right-3 short:z-10 short:flex short:w-72', open && 'bottom-6 short:bottom-[calc(var(--tabs)+.6rem)] short:!bg-panel')}>
          <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-10 shrink-0 items-center justify-between px-4 text-[15px] font-semibold">
            Match centre
            {open ? <ChevronUp className="size-5 text-muted" aria-hidden /> : <ChevronDown className="size-5 text-muted" aria-hidden />}
          </button>
          {open && <Details {...{ tabs, tab, setTab, inn, setPickedInnings }} className="min-h-0 flex-1" />}
        </section>
      )}
      {config.reducedMotion && <p className="sr-only">Reduced motion is on: deliveries are shown without camera movement.</p>}
    </div>
  )
}

function Details({ tabs, tab, setTab, inn, setPickedInnings, className }) {
  return (
    <div className={cx('flex flex-col', className)}>
      <Tabs label="Match details" tabs={tabs} value={tab} onChange={setTab} className="shrink-0 border-y border-line px-1" />
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="tabpanel" tabIndex={0}>
        {(tab === 'scorecard' || tab === 'overs') && inn && <InningsPicker value={inn.number} onChange={setPickedInnings} />}
        {tab === 'commentary' && <Commentary />}
        {tab === 'crease' && <Crease />}
        {tab === 'scorecard' && inn && <Scorecard inn={inn} />}
        {tab === 'overs' && inn && <Overs inn={inn} />}
      </div>
    </div>
  )
}
