import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Lock, LogOut, Trophy } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { formatDateTime } from '../lib/api'
import { Button, PageFrame, Section, cx, usePage } from '../components/UI'

export function ProfilePage() {
  usePage('profile', 'Profile')
  const { user, logout, refreshProfile } = useAuth()
  const navigate = useNavigate()
  useEffect(() => void refreshProfile(), [refreshProfile])
  if (!user) return null

  const { points = 0, predictions = 0, correct = 0 } = user.stats || {}
  const badges = [
    ['Debutant', true, 'Joined BOUNDARYVERSE'],
    ['Predictor', predictions >= 1, 'Make a prediction'],
    ['Bullseye', correct >= 1, 'Get an over exactly right'],
    ['Century club', points >= 100, 'Earn 100 points'],
  ]
  return (
    <PageFrame
      title={user.username}
      lead={`${user.email}${user.created_at ? `, joined ${formatDateTime(user.created_at)}` : ''}`}
      actions={<Button onClick={() => (navigate('/'), logout())}><LogOut className="size-4" aria-hidden /> Sign out</Button>}
    >
      <Section title="Prediction record" aside={<Link to="/leaderboard" className="font-medium text-gold hover:underline">Leaderboard</Link>}>
        <dl className="flex flex-wrap items-end gap-x-10 gap-y-4">
          <div>
            <dt className="text-[15px] text-muted">Points</dt>
            <dd className="num text-6xl leading-none font-bold text-gold">{points}</dd>
          </div>
          {[['Predictions', predictions], ['Correct', correct], ['Correct rate', predictions ? `${Math.round((100 * correct) / predictions)}%` : '-']].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[15px] text-muted">{k}</dt>
              <dd className="num text-3xl leading-tight font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section title="Badges" flush>
        <ul>
          {badges.map(([name, got, how]) => (
            <li key={name} className={cx('flex items-center gap-3 border-b border-line/60 px-4 py-3 last:border-0', !got && 'text-muted')}>
              {got ? <Trophy className="size-5 text-gold" aria-label="Earned" /> : <Lock className="size-5" aria-label="Not earned yet" />}
              <span className="font-medium">{name}</span>
              <span className="ml-auto text-right text-[15px] text-muted">{how}</span>
            </li>
          ))}
        </ul>
      </Section>
      {user.role === 'admin' && (
        <Section title="Admin">
          <p>You can start and pause the match simulator from the <Link to="/match/demo" className="font-medium text-gold hover:underline">live match page</Link>.</p>
        </Section>
      )}
    </PageFrame>
  )
}
