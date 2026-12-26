import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Film, Play, Tv, Youtube } from 'lucide-react'
import { api } from '../lib/api'
import { AmbientCricketBg } from '../components/3d/AmbientCricketBg'
import { EmptyState, ErrorBanner, LoadingState } from '../components/UI'

const CATEGORIES = [
  { key: 'featured', label: 'Featured' },
  { key: 'highlights', label: 'Highlights' },
  { key: 'analysis', label: 'Match Analysis' },
  { key: 'batting', label: 'Batting Tutorials' },
  { key: 'bowling', label: 'Bowling Tutorials' },
  { key: 'news', label: 'Cricket News' },
  { key: 'stadium', label: 'Stadium & Tournament' },
]

function extractYouTubeId(input) {
  const m = (input || '').match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})|^([A-Za-z0-9_-]{11})$/
  )
  return m ? m[1] || m[2] : null
}

export function CricketCinemaPage() {
  const [category, setCategory] = useState('featured')
  const [data, setData] = useState(null)
  const [selectedVideo, setSelectedVideo] = useState(null)
  const [embedFailed, setEmbedFailed] = useState(false)
  const [manualInput, setManualInput] = useState('')
  const [manualError, setManualError] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (cat) => {
    setLoading(true)
    setError('')
    setEmbedFailed(false)
    try {
      const res = await api.videos(cat, 8)
      setData(res)
      if (res.videos?.length) {
        setSelectedVideo(res.videos[0])
      } else {
        setSelectedVideo(null)
      }
    } catch (e) {
      setError(e.message || 'Failed to load Cricket Cinema')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(category)
  }, [category, load])

  const handlePlayManual = (e) => {
    e.preventDefault()
    setManualError('')
    const vid = extractYouTubeId(manualInput.trim())
    if (!vid) {
      setManualError('Enter a valid YouTube video URL or 11-character video ID.')
      return
    }
    setEmbedFailed(false)
    setSelectedVideo({
      id: vid,
      title: 'Custom Cricket Video',
      channel: 'User Configured URL',
      category,
      embed_url: `https://www.youtube-nocookie.com/embed/${vid}?rel=0&modestbranding=1`,
      watch_url: `https://www.youtube.com/watch?v=${vid}`,
    })
    setManualInput('')
  }

  return (
    <div className="relative space-y-6 pb-12">
      <AmbientCricketBg accent="#d4af37" />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white sm:text-3xl flex items-center gap-2.5">
            <Film className="h-7 w-7 text-amber-400" />
            Cricket Cinema
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Official highlights, match analysis, batting & bowling masterclasses via privacy-enhanced YouTube embeds.
          </p>
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setCategory(c.key)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              category === c.key
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-800 bg-[#0d1420]/85 text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load(category)} />}

      {/* Responsive Player */}
      {selectedVideo && (
        <section className="overflow-hidden rounded-3xl border border-amber-500/25 bg-[#0b111c]/90 p-4 sm:p-6 shadow-2xl">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800 bg-black">
            {embedFailed ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <Tv className="mb-3 h-10 w-10 text-amber-400" />
                <p className="font-display text-base font-bold text-white">Video playback unavailable in embed</p>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  The video owner may restrict third-party embedding. Watch directly on YouTube:
                </p>
                <a
                  href={selectedVideo.watch_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Watch on YouTube
                </a>
              </div>
            ) : (
              <iframe
                key={selectedVideo.id}
                src={selectedVideo.embed_url}
                title={selectedVideo.title}
                className="h-full w-full"
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                onError={() => setEmbedFailed(true)}
              />
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">{selectedVideo.title}</h2>
              <p className="text-xs text-slate-400">{selectedVideo.channel}</p>
            </div>
            <a
              href={selectedVideo.watch_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-amber-200"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open on YouTube
            </a>
          </div>
        </section>
      )}

      {loading ? (
        <LoadingState label="Loading Cricket Cinema..." />
      ) : data?.videos?.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.videos.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                setEmbedFailed(false)
                setSelectedVideo(v)
              }}
              className={`group overflow-hidden rounded-2xl border text-left transition ${
                selectedVideo?.id === v.id
                  ? 'border-amber-400/60 bg-amber-500/10'
                  : 'border-slate-800 bg-[#0c1320]/90 hover:border-slate-700'
              }`}
            >
              <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                <img src={v.thumbnail} alt={v.title} className="h-full w-full object-cover transition group-hover:scale-105" />
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition group-hover:opacity-100">
                  <Play className="h-8 w-8 text-white fill-white" />
                </div>
              </div>
              <div className="p-3.5">
                <div className="line-clamp-2 text-xs font-semibold text-white">{v.title}</div>
                <div className="mt-1 text-[11px] text-slate-400">{v.channel}</div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Youtube}
          title="YouTube Data API key not configured"
          description="Set YOUTUBE_API_KEY (or comma-separated YOUTUBE_VIDEO_URLS) in backend/.env to populate Cricket Cinema automatically, or paste any official YouTube cricket URL below."
        />
      )}

      {/* Manual URL Player + Official Channels */}
      <div className="grid gap-5 lg:grid-cols-12">
        <form
          onSubmit={handlePlayManual}
          className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0c1320]/90 p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold text-white">Play Official Cricket YouTube URL</h3>
          <p className="text-xs text-slate-400">
            Paste any legitimate YouTube cricket highlight or tutorial URL to watch inside Cricket Cinema.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-[#070b12] px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400/60"
            />
            <button
              type="submit"
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
            >
              Load Video
            </button>
          </div>
          {manualError && <p className="text-xs text-rose-300">{manualError}</p>}
        </form>

        <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0c1320]/90 p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-white">Official Cricket Channels</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(data?.official_channels || [
              { name: 'ICC Official', url: 'https://www.youtube.com/@ICC' },
              { name: 'IPL Official', url: 'https://www.youtube.com/@IPL' },
              { name: 'ECB Official', url: 'https://www.youtube.com/@ECB' },
              { name: 'Cricket Australia', url: 'https://www.youtube.com/@cricketcomau' },
            ]).map((ch) => (
              <a
                key={ch.url}
                href={ch.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-400/40 hover:text-amber-200"
              >
                <span className="truncate">{ch.name}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
