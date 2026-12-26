import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, formatDateTime } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useMatch, useMatchEvent } from '../context/MatchContext'
import { Button, DataTable, EmptyState, ErrorBanner, LoadingState, MatchSelector, PageFrame, Section, Tabs, useMatchParam, usePage } from '../components/UI'
import { world } from '../world/worldStore'

const MEDAL = ['#e0ae3d', '#c9cdc8', '#b9793f']

export function LeaderboardPage() {
  usePage('leaderboard', 'Leaderboard')
  useMatchParam()
  const { user } = useAuth()
  const { detail, offline } = useMatch()
  const [scope, setScope] = useState('match')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const matchId = detail?.id

  const load = useCallback(async () => {
    if (scope === 'match' && !matchId) return
    try {
      setRows(await (scope === 'match' ? api.leaderboard(matchId) : api.overallLeaderboard()))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [scope, matchId])
  useEffect(() => {
    setRows(null)
    load()
    const t = setInterval(load, 30000) // new predictions by other fans; scored overs arrive by socket
    return () => clearInterval(t)
  }, [load, offline])
  useMatchEvent((e) => {
    if (e.type === 'over_complete' || e.type === 'innings_transition') load()
  })

  useEffect(() => world.set({ podium: (rows || []).slice(0, 3) }), [rows])
  useEffect(() => () => world.set({ podium: [] }), [])

  const all = scope === 'all'
  return (
    <PageFrame title="Leaderboard" lead="Points from over predictions, updated as each over is scored." actions={!all && <MatchSelector />}>
      <Section flush>
        <Tabs label="Leaderboard" className="border-b border-line px-1" value={scope} onChange={setScope} tabs={[['match', detail ? `${detail.team_a_short} v ${detail.team_b_short}` : 'This match'], ['all', 'All matches']]} />
        {error && !rows && offline && <EmptyState title="Leaderboard unavailable offline" description="It loads when you are back online." />}
        {error && !offline && <div className="p-3"><ErrorBanner message={error} onRetry={load} /></div>}
        {!rows && !error && <LoadingState label="Counting points" />}
        {rows?.length === 0 && (
          <EmptyState title="The podium is empty" description="Nobody has made a prediction here yet." action={<Button as={Link} kind="gold" to={`/predictions?matchId=${detail?.slug || 'demo'}`}>Make a prediction</Button>} />
        )}
        {rows?.length > 0 && (
          <DataTable
            caption="Leaderboard"
            head={['Fan', 'Correct', ...(all ? ['Accuracy'] : []), 'Points']}
            rows={rows.map((r) => ({
              key: r.username,
              active: r.username === user?.username,
              cells: [
                <span className="flex items-center gap-3">
                  <span className="num grid size-8 shrink-0 place-items-center rounded-full text-lg font-bold" style={r.rank <= 3 ? { background: MEDAL[r.rank - 1], color: '#17130a' } : undefined}>
                    {r.rank}
                  </span>
                  <span className="min-w-0">
                    <span className="block break-all">{r.username}{r.username === user?.username && <span className="ml-2 text-sm font-semibold text-gold">You</span>}</span>
                    {all && r.member_since && <span className="block text-sm font-normal text-muted">Joined {formatDateTime(r.member_since)}</span>}
                  </span>
                </span>,
                r.correct,
                ...(all ? [r.accuracy == null ? '-' : `${r.accuracy}%`] : []),
                <b className="text-xl text-gold">{r.points}</b>,
              ],
            }))}
          />
        )}
      </Section>
    </PageFrame>
  )
}
