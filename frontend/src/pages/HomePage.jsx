import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowRight } from 'lucide-react'
import { api, formatDateTime } from '../lib/api'
import { useMatch } from '../context/MatchContext'
import { BallPill, Button, ErrorBanner, Footer, StatusBadge, TeamBadge, cx, usePage } from '../components/UI'
import { chaseLine, teamShort } from '../components/Scoreboard'
import { world } from '../world/worldStore'

/** Tell the camera how far down the page we are; it flies through the ground to match. */
function useScrollFlight() {
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      world.set({ scroll: max > 0 ? Math.min(1, window.scrollY / max) : 0 })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])
}

function HeroScore() {
  const { detail: d, error, reload } = useMatch()
  if (error && !d) return <ErrorBanner message={error} onRetry={reload} />
  if (!d) return <div className="panel h-[7.5rem] w-full max-w-md" aria-hidden />
  return (
    <Link to={`/match/${d.slug}`} className="panel block w-full max-w-md overflow-hidden transition-colors hover:border-ink/40">
      <div className="flex items-center gap-3 px-4 py-3">
        <TeamBadge short={teamShort(d, d.batting_team)} size="lg" />
        <div className="min-w-0 flex-1">
          <StatusBadge status={d.status} />
          <p className="truncate font-medium">{d.team_a_short} v {d.team_b_short}, {d.format}</p>
        </div>
        <p className="num text-right text-4xl leading-none font-bold">
          {d.score.runs}/{d.score.wickets}
          <span className="block text-lg font-medium text-muted">{d.score.overs} overs</span>
        </p>
      </div>
      <p className="bg-gold px-4 py-1.5 text-[15px] font-semibold text-gold-deep">{chaseLine(d)}</p>
    </Link>
  )
}

function Fixture({ m }) {
  const score = (short) => {
    const i = m.innings_scores.find((x) => x.batting_team_short === short)
    return i && (i.score.legal_balls || i.score.runs) ? `${i.score.runs}/${i.score.wickets}` : ''
  }
  return (
    <Link to={`/match/${m.slug}`} className="block border-b border-line/70 px-4 py-3 transition-colors last:border-0 hover:bg-raise/70">
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <StatusBadge status={m.status} />
        <span className="truncate">{m.format}, {m.venue}</span>
      </div>
      {[[m.team_a, m.team_a_short], [m.team_b, m.team_b_short]].map(([name, short]) => (
        <div key={short} className="mt-1.5 flex items-center gap-2.5">
          <TeamBadge short={short} size="sm" />
          <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
          <span className="num text-xl font-semibold">{score(short)}</span>
        </div>
      ))}
      <p className="mt-1.5 text-[15px] text-muted">{m.status === 'upcoming' ? `Scheduled for ${formatDateTime(m.scheduled_at)}` : chaseLine(m)}</p>
    </Link>
  )
}

function Chapter({ title, children, right = false, action }) {
  return (
    <section className={cx('flex min-h-[92svh] items-center py-10', right && 'lg:justify-end')}>
      <div className="w-full max-w-xl">
        <div className="mb-3 flex items-end justify-between gap-4 [text-shadow:0_1px_14px_rgb(0_0_0/.85)]">
          <h2 className="text-4xl leading-none font-bold sm:text-5xl">{title}</h2>
          {action}
        </div>
        {children}
      </div>
    </section>
  )
}

const best = (list, score) => [...list].sort((a, b) => score(b) - score(a))

export function HomePage() {
  usePage('home')
  useScrollFlight()
  const { matches, detail, balls } = useMatch()
  const [result, setResult] = useState(null) // latest finished match, for players and highlights
  const [videos, setVideos] = useState(null)
  const next = useRef(null)

  const finished = useMemo(() => matches.filter((m) => m.status === 'completed').sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))[0], [matches])
  useEffect(() => {
    if (!finished) return
    let on = true
    Promise.all([api.match(finished.id), api.balls(finished.id)])
      .then(([d, b]) => on && setResult({ detail: d, balls: b }))
      .catch(() => {})
    return () => (on = false)
  }, [finished?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let on = true
    api.videos('featured', 3).then((v) => on && setVideos(v)).catch(() => on && setVideos({ videos: [], official_channels: [] }))
    return () => (on = false)
  }, [])

  // Prefer the match being played; fall back to the last result until enough has happened
  const key = (list) => list.filter((b) => b.wicket || b.bat_runs >= 4)
  const live = key(balls).length >= 4 && detail
  const source = live ? { detail, balls } : result || { detail, balls }
  const highlights = key(source.balls || []).slice(-5).reverse()
  const players = useMemo(() => {
    const inns = source.detail?.innings || []
    const bat = best(inns.flatMap((i) => i.batting.map((p) => ({ ...p, team: i.batting_team_short }))), (p) => p.runs * 1000 - p.balls)
    const bowl = best(inns.flatMap((i) => i.bowling.map((p) => ({ ...p, team: i.bowling_team_short }))), (p) => p.wickets * 1000 - p.runs)
    return [
      ...bat.filter((p) => p.runs > 0).slice(0, 2).map((p) => ({ key: `b${p.player_id}`, name: p.name, team: p.team, figure: `${p.runs}${p.out ? '' : '*'}`, detail: `off ${p.balls} balls, ${p.fours} fours, ${p.sixes} sixes` })),
      ...bowl.filter((p) => p.wickets > 0).slice(0, 2).map((p) => ({ key: `w${p.player_id}`, name: p.name, team: p.team, figure: `${p.wickets}/${p.runs}`, detail: `in ${p.overs} overs, economy ${p.economy.toFixed(2)}` })),
    ]
  }, [source.detail])
  const from = source.detail && `${source.detail.team_a_short} v ${source.detail.team_b_short}${live ? ', live now' : ''}`

  return (
    <div className="stage relative z-10 px-4 pb-[calc(var(--tabs)+1.5rem)] sm:px-6 lg:px-12">
      <section className="flex min-h-svh flex-col justify-end gap-5 pt-[var(--nav)] pb-20 lg:justify-center lg:pb-10">
        <div className="[text-shadow:0_2px_22px_rgb(0_0_0/.75)]">
          <h1 className="text-[min(14.5vw,30svh,9.5rem)] leading-[.86] font-bold tracking-[-.01em]">BOUNDARYVERSE</h1>
          <p className="mt-3 font-display text-3xl font-medium sm:text-4xl">Step Inside the Game.</p>
        </div>
        <HeroScore />
        <div className="flex flex-wrap gap-3">
          <Button as={Link} to="/match/demo" kind="gold" size="lg">
            Enter stadium <ArrowRight className="size-5" aria-hidden />
          </Button>
          <Button size="lg" onClick={() => next.current?.scrollIntoView({ behavior: 'smooth' })}>
            Tour the ground <ArrowDown className="size-5" aria-hidden />
          </Button>
        </div>
      </section>

      <div ref={next}>
        <Chapter title="Matches">
          <div className="panel overflow-hidden">
            {[...matches].sort((a, b) => ['live', 'upcoming', 'completed'].indexOf(a.status) - ['live', 'upcoming', 'completed'].indexOf(b.status)).slice(0, 5).map((m) => <Fixture key={m.id} m={m} />)}
          </div>
        </Chapter>
      </div>

      <Chapter title="Big moments" right action={from && <span className="rounded-md bg-night/80 px-2.5 py-1 text-sm">{from}</span>}>
        <ol className="panel overflow-hidden">
          {highlights.map((b) => (
            <li key={b.seq} className="flex items-start gap-3 border-b border-line/70 px-4 py-3 last:border-0">
              <BallPill label={b.label} />
              <div>
                <p className="leading-snug">{b.ai_commentary || b.commentary}</p>
                <p className="mt-0.5 text-sm text-muted">Innings {b.innings_number}, over {b.over}</p>
              </div>
            </li>
          ))}
          {!highlights.length && <li className="px-4 py-6 text-muted">Fours, sixes and wickets will appear here.</li>}
        </ol>
      </Chapter>

      <Chapter title="Featured players" action={from && <span className="rounded-md bg-night/80 px-2.5 py-1 text-sm">{from}</span>}>
        <ul className="panel overflow-hidden">
          {players.map((p) => (
            <li key={p.key} className="flex items-center gap-3 border-b border-line/70 px-4 py-3 last:border-0">
              <TeamBadge short={p.team} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-semibold">{p.name}</p>
                <p className="text-[15px] text-muted">{p.detail}</p>
              </div>
              <span className="num text-4xl font-bold">{p.figure}</span>
            </li>
          ))}
          {!players.length && <li className="px-4 py-6 text-muted">Top performers appear once a match is under way.</li>}
        </ul>
      </Chapter>

      <section className="flex min-h-[96svh] flex-col justify-end pt-[38svh] pb-4">
        <div className="mx-auto w-full max-w-5xl">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3 [text-shadow:0_1px_14px_rgb(0_0_0/.85)]">
            <h2 className="text-4xl leading-none font-bold sm:text-5xl">Cricket Cinema</h2>
            <Button as={Link} to="/cinema">Open the cinema</Button>
          </div>
          {videos?.videos.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {videos.videos.map((v) => (
                <Link key={v.id} to={`/cinema?v=${v.id}`} className="panel overflow-hidden hover:border-ink/40">
                  <img src={v.thumbnail} alt="" loading="lazy" className="aspect-video w-full object-cover" />
                  <span className="line-clamp-2 p-3 pb-0 text-[15px] leading-snug font-medium">{v.title}</span>
                  <span className="block px-3 pt-1 pb-3 text-sm text-muted">{v.channel}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="panel p-4">
              <p className="text-[15px]">Watch highlights and coaching from official channels:</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {(videos?.official_channels || []).map((c) => (
                  <li key={c.url}><Button as="a" size="sm" href={c.url} target="_blank" rel="noopener">{c.name}</Button></li>
                ))}
              </ul>
            </div>
          )}
          <Footer />
        </div>
      </section>
    </div>
  )
}
