import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { api } from '../lib/api'
import { Button, EmptyState, ErrorBanner, LoadingState, PageFrame, Section, Tabs, cx, usePage } from '../components/UI'
import { VideoPlayer } from '../components/VideoPlayer'

const CATEGORIES = [
  ['featured', 'Featured'],
  ['highlights', 'Highlights'],
  ['analysis', 'Match analysis'],
  ['tutorials', 'Tutorials'],
  ['batting', 'Batting'],
  ['bowling', 'Bowling'],
  ['news', 'News'],
  ['stadium', 'Stadiums and tournaments'],
]

function videoId(input) {
  const m = input.trim().match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])|^([\w-]{11})$/)
  return m ? m[1] || m[2] : null
}

export function VideoCard({ video, active, onSelect }) {
  const [broken, setBroken] = useState(false)
  return (
    <button type="button" onClick={onSelect} aria-pressed={active} className={cx('group overflow-hidden rounded-lg border bg-panel text-left transition-colors', active ? 'border-gold' : 'border-line hover:border-ink/40')}>
      <span className="block aspect-video overflow-hidden bg-raise">
        {!broken && <img src={video.thumbnail} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />}
      </span>
      <span className="block p-3">
        <span className="line-clamp-2 text-[15px] leading-snug font-medium">{video.title}</span>
        <span className="mt-1 block text-sm text-muted">{video.channel}</span>
      </span>
    </button>
  )
}

export function CricketCinemaPage() {
  usePage('cinema', 'Cricket Cinema')
  const [params, setParams] = useSearchParams()
  const category = CATEGORIES.some(([k]) => k === params.get('show')) ? params.get('show') : 'featured'
  const [data, setData] = useState(null)
  const [video, setVideo] = useState(null)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [linkError, setLinkError] = useState('')
  const wanted = useRef(params.get('v'))
  const player = useRef(null)

  const load = useCallback(async () => {
    setData(null)
    setError('')
    try {
      const res = await api.videos(category)
      setData(res)
      setVideo(res.videos.find((v) => v.id === wanted.current) || res.videos[0] || null)
      wanted.current = null
    } catch (e) {
      setError(e.message)
    }
  }, [category])
  useEffect(() => void load(), [load])

  const play = (v) => {
    setVideo(v)
    player.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  const playLink = (e) => {
    e.preventDefault()
    const id = videoId(link)
    if (!id) return setLinkError('That is not a YouTube video link. It should look like youtube.com/watch?v=...')
    setLinkError('')
    setLink('')
    play({ id, title: 'Video from your link', channel: 'YouTube', watch_url: `https://www.youtube.com/watch?v=${id}` })
  }

  return (
    <PageFrame wide screen title="Cricket Cinema" lead="Highlights, analysis and coaching from YouTube, on the big screen.">
      <div className="panel px-1">
        <Tabs label="Video category" tabs={CATEGORIES} value={category} onChange={(k) => setParams({ show: k }, { replace: true })} />
      </div>
      {error && <ErrorBanner message={error} onRetry={load} />}
      {data?.error && <p role="status" className="panel px-4 py-3 text-[15px]">{data.error}</p>}

      <div ref={player}>
        {video && (
          <section className="panel p-3 sm:p-4" aria-label="Player">
            <VideoPlayer key={video.id} video={video} />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl leading-tight font-semibold">{video.title}</h2>
                <p className="text-sm text-muted">{video.channel}</p>
              </div>
              <Button as="a" size="sm" href={video.watch_url} target="_blank" rel="noopener">
                Watch on YouTube <ExternalLink className="size-4" aria-hidden />
              </Button>
            </div>
          </section>
        )}
      </div>

      {!data && !error && <div className="panel"><LoadingState label="Finding videos" /></div>}
      {data?.videos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {data.videos.map((v) => <VideoCard key={v.id} video={v} active={v.id === video?.id} onSelect={() => play(v)} />)}
        </div>
      )}
      {data && !data.videos.length && !video && (
        <div className="panel">
          <EmptyState
            title={data.configured ? 'Nothing in this category yet' : 'No videos have been set up yet'}
            description={data.configured ? 'Try another category, or open an official channel below.' : 'The site owner can add a YouTube API key or a list of video links. Until then, paste a link or open an official channel below.'}
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Play a YouTube link">
          <form onSubmit={playLink}>
            <label htmlFor="yt" className="text-[15px] text-muted">Paste any cricket video from YouTube</label>
            <div className="mt-2 flex gap-2">
              <input id="yt" value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="https://www.youtube.com/watch?v=..." aria-invalid={Boolean(linkError)} aria-describedby="yt-error" className="field" />
              <Button type="submit" kind="gold">Play</Button>
            </div>
            <p id="yt-error" role="alert" className="mt-2 text-[15px] text-wicket empty:hidden">{linkError}</p>
          </form>
        </Section>
        <Section title="Official channels">
          <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {(data?.official_channels || []).map((c) => (
              <li key={c.url}>
                <a href={c.url} target="_blank" rel="noopener" className="flex min-h-11 items-center justify-between gap-2 text-[15px] font-medium hover:text-gold">
                  {c.name} <ExternalLink className="size-4 shrink-0 text-muted" aria-label="opens YouTube" />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </PageFrame>
  )
}
