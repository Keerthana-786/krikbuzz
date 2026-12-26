import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useMatch } from '../context/MatchContext'
import { onMoment } from '../world/matchPlay'
import { BallPill, StatusBadge, TeamBadge, cx } from './UI'

export const teamShort = (d, name) => (name === d.team_a ? d.team_a_short : d.team_b_short)

export function chaseLine(d) {
  if (d.result_text) return d.result_text
  const s = d.score
  if (s.target) {
    if (!s.required_runs) return `Target ${s.target} reached`
    return `Need ${s.required_runs} from ${s.balls_remaining} balls${s.required_run_rate ? `, at ${s.required_run_rate.toFixed(2)} an over` : ''}`
  }
  if (d.status === 'upcoming') return 'Waiting for the first ball'
  return `Run rate ${s.run_rate.toFixed(2)}`
}

/** Balls of the over in progress, exactly as the backend recorded them. */
export function useThisOver() {
  const { balls } = useMatch()
  const last = balls.at(-1)
  if (!last) return []
  return balls.filter((b) => b.over === last.over && b.innings_number === last.innings_number)
}

/** The broadcast score strip. */
export function ScoreBug({ className }) {
  const { detail: d } = useMatch()
  const over = useThisOver()
  if (!d) return null
  const bat = teamShort(d, d.batting_team)
  return (
    <section aria-label="Scoreboard" className={cx('panel overflow-hidden !bg-panel/92', className)}>
      <div className="flex items-center gap-3 px-3 py-2 sm:gap-5 sm:px-5 sm:py-3 short:gap-3 short:px-3 short:py-1.5">
        <TeamBadge short={bat} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight font-semibold sm:text-2xl short:text-lg">{d.batting_team}</h1>
          <p className="flex items-center gap-2 text-sm text-muted sm:text-[15px]">
            <StatusBadge status={d.status} />
            <span className="truncate">v {bat === d.team_a_short ? d.team_b : d.team_a}
            <span className="hidden sm:inline short:hidden">, {d.format}, innings {d.current_innings}</span></span>
          </p>
        </div>
        <div className="flex items-baseline gap-2 sm:gap-3">
          <span className="num text-4xl leading-none font-bold sm:text-6xl short:text-4xl">
            {d.score.runs}/{d.score.wickets}
          </span>
          <span className="num text-xl font-medium text-muted sm:text-3xl">
            {d.score.overs}
            <span className="sr-only"> overs</span>
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line bg-gold px-3 py-1.5 text-gold-deep sm:px-5">
        <p className="min-w-0 text-[15px] leading-snug font-semibold sm:text-base">{chaseLine(d)}</p>
        <div className="scroll-x hidden items-center gap-1 rounded-full bg-panel px-1.5 py-1 sm:flex short:hidden" aria-label="This over">
          {over.length ? over.map((b) => <BallPill key={b.seq} label={b.label} size="sm" />) : <span className="px-2 text-sm text-muted">New over</span>}
        </div>
      </div>
    </section>
  )
}

const WORDS = { FOUR: 'Four', SIX: 'Six', WICKET: 'Wicket', WIDE: 'Wide', NO_BALL: 'No ball' }

/** Announces the outcome at the moment it happens on the field. */
export function MomentBanner() {
  const [play, setPlay] = useState(null)
  useEffect(() => {
    let t
    const off = onMoment((p) => {
      if (!WORDS[p.kind]) return
      setPlay(p)
      clearTimeout(t)
      t = setTimeout(() => setPlay(null), 1300)
    })
    return () => {
      off()
      clearTimeout(t)
    }
  }, [])
  const big = play && ['FOUR', 'SIX', 'WICKET'].includes(play.kind)
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[24%] z-20 grid justify-items-center" aria-hidden>
      <AnimatePresence>
        {play && (
          <motion.div
            key={play.ball.seq}
            initial={{ opacity: 0, clipPath: 'inset(0 50% 0 50%)' }}
            animate={{ opacity: 1, clipPath: 'inset(0 0% 0 0%)' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
            className={cx(
              'px-8 font-display font-bold tracking-wide',
              big ? 'py-1 text-7xl sm:text-9xl short:text-6xl' : 'py-1 text-3xl',
              play.kind === 'WICKET' ? 'bg-[#a63c28] text-white' : big ? 'bg-gold text-gold-deep' : 'bg-panel text-gold'
            )}
          >
            {WORDS[play.kind]}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
