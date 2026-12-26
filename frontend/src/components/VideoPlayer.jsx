import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button, LoadingState } from './UI'

let apiPromise
/** Loads the official IFrame Player API once, only when a video is actually opened. */
function loadPlayerApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      resolve(window.YT)
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => {
      apiPromise = undefined // allow a retry
      s.remove()
      reject(new Error('blocked'))
    }
    document.head.append(s)
  })
  return apiPromise
}

const REASONS = {
  2: 'This link does not point to a valid video.',
  5: 'The YouTube player could not play this video here.',
  100: 'This video has been removed or made private.',
  101: 'The owner does not allow this video to play on other sites.',
  150: 'The owner does not allow this video to play on other sites.',
  153: 'YouTube could not verify this page, so it will not play the video here.',
}

/** Official YouTube player on the privacy-enhanced domain. Never autoplays. */
export function VideoPlayer({ video }) {
  const mount = useRef(null)
  const [state, setState] = useState('loading') // loading | ready | error
  const [reason, setReason] = useState('')

  useEffect(() => {
    let player
    let cancelled = false
    setState('loading')
    const fail = (message) => {
      if (cancelled) return
      setReason(message)
      setState('error')
    }
    // The API replaces the node it is given, so hand it one React does not own
    const holder = document.createElement('div')
    mount.current.replaceChildren(holder)
    const slow = setTimeout(() => fail('YouTube did not respond. It may be blocked on this network.'), 12000)
    loadPlayerApi()
      .then((YT) => {
        if (cancelled) return
        player = new YT.Player(holder, {
          host: 'https://www.youtube-nocookie.com',
          videoId: video.id,
          width: '100%',
          height: '100%',
          playerVars: { rel: 0, playsinline: 1, autoplay: 0, origin: window.location.origin },
          events: {
            onReady: () => {
              clearTimeout(slow)
              if (cancelled) return
              player.getIframe().title = video.title
              setState((s) => (s === 'error' ? s : 'ready'))
            },
            onError: (e) => {
              clearTimeout(slow)
              fail(REASONS[e.data] || 'This video could not be played.')
            },
          },
        })
      })
      .catch(() => {
        clearTimeout(slow)
        fail('YouTube could not be loaded. A blocker or your network may be stopping it.')
      })
    return () => {
      cancelled = true
      clearTimeout(slow)
      player?.destroy?.()
    }
  }, [video.id, video.title])

  return (
    <div data-solid className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      <div ref={mount} className={state === 'error' ? 'hidden' : 'h-full w-full [&>iframe]:h-full [&>iframe]:w-full'} />
      {state === 'loading' && <div className="absolute inset-0 grid place-content-center"><LoadingState label="Loading video" /></div>}
      {state === 'error' && (
        <div role="alert" className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-4 text-center">
          <p className="max-w-sm text-[15px]">{reason}</p>
          <Button as="a" kind="gold" href={video.watch_url} target="_blank" rel="noopener">
            Watch on YouTube <ExternalLink className="size-4" aria-hidden />
          </Button>
        </div>
      )}
    </div>
  )
}
