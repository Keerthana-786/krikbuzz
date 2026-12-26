import { useEffect, useMemo, useRef, useState } from 'react'
import { useGraphics } from '../context/GraphicsContext'
import { useLiveDetail, useMatch } from '../context/MatchContext'
import { SERIES } from '../lib/teams'
import { DataTable, EmptyState, ErrorBanner, LoadingState, MatchSelector, PageFrame, Section, Tabs, useMatchParam, usePage } from '../components/UI'
import { useWorld, world } from '../world/worldStore'

function useWidth() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

const niceStep = (max) => [2, 5, 10, 20, 25, 50, 100].find((s) => max / s <= 5) || 100

/** Score by over for each innings, with wickets marked and a crosshair readout. */
function Progression({ innings, overs }) {
  const [box, W] = useWidth()
  const [hover, setHover] = useState(null)
  const H = 250
  const pad = { l: 38, r: 46, t: 14, b: 38 }
  const top = Math.max(20, ...innings.map((i) => i.score.runs))
  const step = niceStep(top)
  const yMax = Math.ceil(top / step) * step
  const x = (o) => pad.l + (o / overs) * Math.max(1, W - pad.l - pad.r)
  const y = (r) => H - pad.b - (r / yMax) * (H - pad.t - pad.b)
  const series = innings.map((i) => ({
    short: i.batting_team_short,
    pts: [{ o: 0, r: 0, w: 0 }, ...i.overs_breakdown.map((o) => ({ o: o.over, r: o.cumulative_runs, w: o.wickets, total: o.cumulative_wickets }))],
  }))
  const pick = (e) => {
    const { left } = box.current.getBoundingClientRect()
    const o = Math.round(((e.clientX - left - pad.l) / (W - pad.l - pad.r)) * overs)
    setHover(o >= 1 && o <= overs ? o : null)
  }
  // End labels must not sit on each other
  const ends = series.map((s) => y(s.pts.at(-1).r))
  const collide = ends.length > 1 && Math.abs(ends[0] - ends[1]) < 16 && Math.abs(series[0].pts.length - series[1].pts.length) * ((W - pad.l - pad.r) / overs) < 40
  return (
    <div ref={box} className="relative">
      <Legend innings={innings} />
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label="Score progression by over. The same figures are in the over by over table below." onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)} className="block touch-pan-y">
          {Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step).map((r) => (
            <g key={r}>
              <line x1={pad.l} x2={W - pad.r} y1={y(r)} y2={y(r)} stroke="rgb(236 230 212 / .1)" />
              <text x={pad.l - 8} y={y(r) + 4} textAnchor="end" className="fill-muted text-[13px]">{r}</text>
            </g>
          ))}
          {Array.from({ length: Math.floor(overs / 5) + 1 }, (_, i) => i * 5).map((o) => (
            <text key={o} x={x(o)} y={H - pad.b + 18} textAnchor="middle" className="fill-muted text-[13px]">{o}</text>
          ))}
          <text x={(pad.l + W - pad.r) / 2} y={H - 3} textAnchor="middle" className="fill-muted text-[13px]">Overs</text>
          {hover && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="rgb(236 230 212 / .4)" />}
          {series.map((s, i) => (
            <g key={i}>
              <polyline fill="none" stroke={SERIES[i]} strokeWidth="2" strokeLinejoin="round" points={s.pts.map((p) => `${x(p.o)},${y(p.r)}`).join(' ')} />
              {s.pts.filter((p) => p.w).map((p) => (
                <circle key={p.o} cx={x(p.o)} cy={y(p.r)} r="4.5" fill={SERIES[i]} stroke="#101714" strokeWidth="2" />
              ))}
              {hover != null && s.pts[hover] && <circle cx={x(hover)} cy={y(s.pts[hover].r)} r="6" fill={SERIES[i]} stroke="#f4f1e8" strokeWidth="2" />}
              <text x={x(s.pts.at(-1).o) + 8} y={ends[i] + 4 + (collide ? (ends[i] <= ends[1 - i] && !(ends[0] === ends[1] && i) ? -8 : 8) : 0)} className="fill-ink text-[14px] font-semibold">{s.short}</text>
            </g>
          ))}
        </svg>
      )}
      {hover && series.some((s) => s.pts[hover]) && (
        <div className="pointer-events-none absolute top-9 z-10 rounded-md border border-line bg-night px-3 py-2 text-sm shadow-lg" style={{ left: Math.min(Math.max(x(hover) - 60, 0), Math.max(0, W - 150)) }}>
          <p className="text-muted">After over {hover}</p>
          {series.map((s, i) => s.pts[hover] && (
            <p key={i} className="flex items-center gap-2 font-medium">
              <span className="h-0.5 w-3" style={{ background: SERIES[i] }} /> {s.short} {s.pts[hover].r}/{s.pts[hover].total}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

function Legend({ innings }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
      {innings.map((i, n) => (
        <li key={i.number} className="flex items-center gap-2">
          <span className="size-3 rounded-sm" style={{ background: SERIES[n] }} aria-hidden /> {i.batting_team}
        </li>
      ))}
      <li className="flex items-center gap-2 text-muted"><span className="size-2.5 rounded-full border-2 border-muted" aria-hidden /> Wicket in the over</li>
    </ul>
  )
}

/** Flat version of the stadium bars, for devices without 3D. */
function Manhattan({ innings, overs }) {
  const max = Math.max(12, ...innings.flatMap((i) => i.overs_breakdown.map((o) => o.runs)))
  return innings.map((inn, s) => (
    <figure key={inn.number} className="mt-3 first:mt-0">
      <figcaption className="mb-1 text-[15px]">{inn.batting_team}, runs per over</figcaption>
      <div className="flex h-28 items-end gap-0.5 border-b border-line">
        {Array.from({ length: overs }, (_, i) => inn.overs_breakdown[i]).map((o, i) => (
          <div key={i} title={o && `Over ${o.over}: ${o.runs} runs, ${o.wickets} wickets`} className="relative flex-1 rounded-t-[4px]" style={{ height: o ? `${Math.max(2, (o.runs / max) * 82)}%` : 0, background: SERIES[s] }}>
            {o?.wickets > 0 && <span className="absolute -top-2.5 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-wicket" />}
          </div>
        ))}
      </div>
    </figure>
  ))
}

export function AnalyticsPage() {
  usePage('analytics', 'Analytics')
  useMatchParam()
  useLiveDetail()
  const { config } = useGraphics()
  const { detail, loading, error, reload } = useMatch()
  const focus = useWorld((s) => s.barFocus)
  const [tab, setTab] = useState(null)
  const innings = useMemo(() => (detail?.innings || []).filter((i) => i.overs_breakdown.length), [detail])
  const overs = detail?.overs_limit || 20

  useEffect(() => {
    world.set({ bars: innings.map((i) => ({ short: i.batting_team_short, overs: i.overs_breakdown.map(({ over, runs, wickets }) => ({ over, runs, wickets })) })) })
  }, [innings])
  useEffect(() => () => world.set({ bars: null, barFocus: null }), [])

  const inn = innings.find((i) => i.number === tab) || innings.at(-1)
  const picked = focus && innings[focus.series]?.overs_breakdown.find((o) => o.over === focus.over)
  const compare = [
    ['Score', (i) => `${i.score.runs}/${i.score.wickets}`],
    ['Overs', (i) => i.score.overs],
    ['Run rate', (i) => i.score.run_rate.toFixed(2)],
    ['Fours', (i) => i.score.fours],
    ['Sixes', (i) => i.score.sixes],
    ['Extras', (i) => i.extras.total],
    ['Best over', (i) => Math.max(...i.overs_breakdown.map((o) => o.runs))],
  ]

  return (
    <PageFrame title="Analytics" lead={config.use3D ? 'The bars on the outfield are runs per over. Touch one for its figures; the red balls are wickets.' : 'Runs, wickets and partnerships from the official ball-by-ball record.'} actions={<MatchSelector />}>
      {error && !detail && <ErrorBanner message={error} onRetry={reload} />}
      {loading && !detail && <div className="panel"><LoadingState label="Reading the scorebook" /></div>}
      {detail && !innings.length && <div className="panel"><EmptyState title="No overs to analyse yet" description="Pick a match that has started." /></div>}
      {innings.length > 0 && (
        <>
          {config.use3D && (
            <p role="status" className="panel px-4 py-3 text-[15px]">
              {picked ? <><b className="font-semibold">{innings[focus.series].batting_team}, over {picked.over}:</b> {picked.runs} runs, {picked.wickets} {picked.wickets === 1 ? 'wicket' : 'wickets'}, {picked.cumulative_runs}/{picked.cumulative_wickets} at the end</> : <span className="text-muted">Touch a bar to read that over.</span>}
            </p>
          )}
          {!config.use3D && <Section title="Runs per over"><Manhattan innings={innings} overs={overs} /></Section>}
          <Section title="Score progression"><Progression innings={innings} overs={overs} /></Section>
          <Section flush title="Innings comparison">
            <DataTable caption="Innings comparison" head={['', ...innings.map((i) => i.batting_team_short)]} rows={compare.map(([label, get]) => ({ key: label, cells: [label, ...innings.map(get)] }))} />
          </Section>
          <Section flush title="Innings in detail">
            {innings.length > 1 && <Tabs label="Innings" className="border-b border-line px-1" value={inn.number} onChange={setTab} tabs={innings.map((i) => [i.number, i.batting_team])} />}
            <h3 className="px-4 pt-3 text-lg font-semibold">Partnerships</h3>
            <DataTable
              caption={`${inn.batting_team} partnerships`}
              head={['Pair', 'Runs', 'Balls']}
              rows={inn.partnerships.map((p) => ({ key: p.wicket, active: p.unbroken, cells: [<>{p.batters.join(' and ')}<span className="block text-sm font-normal text-muted">{p.unbroken ? 'Unbroken' : `Wicket ${p.wicket}`}</span></>, p.runs, p.balls] }))}
            />
            <h3 className="border-t border-line px-4 pt-3 text-lg font-semibold">Over by over</h3>
            <DataTable
              caption={`${inn.batting_team} over by over`}
              head={['Over', 'Runs', 'Wkts', 'Score', 'Run rate']}
              rows={inn.overs_breakdown.map((o) => ({ key: o.over, cells: [o.over, o.runs, o.wickets, `${o.cumulative_runs}/${o.cumulative_wickets}`, o.run_rate.toFixed(2)] }))}
            />
          </Section>
        </>
      )}
    </PageFrame>
  )
}
