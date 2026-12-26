import { useCallback, useEffect, useRef, useState } from 'react'
import { dictationError, joinSpoken, sentences } from '../lib/speech'

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
export const canDictate = Boolean(Recognition)
export const canRead = 'speechSynthesis' in window

/**
 * Turns speech into text with the browser's own recogniser. It only fills in the question; the
 * person checks it and sends it. `state` is idle, starting (permission may be on screen) or listening.
 */
export function useDictation(onText) {
  const [state, setState] = useState('idle')
  const [message, setMessage] = useState(null) // { ok, text }
  const active = useRef(null)
  const write = useRef(onText)
  write.current = onText

  const stop = useCallback(() => {
    const rec = active.current
    if (!rec) return
    rec.stop()
    setTimeout(() => active.current === rec && rec.abort(), 1500) // some phones never confirm a stop
  }, [])
  const cancel = useCallback(() => {
    active.current?.abort()
    active.current = null
    setState('idle')
  }, [])
  useEffect(() => cancel, [cancel])

  const start = useCallback((typed) => {
    if (active.current) return
    const rec = new Recognition()
    let heard = ''
    let failed = null
    active.current = rec
    rec.lang = /^en/i.test(navigator.language) ? navigator.language : 'en-GB' // answers and player names are in English
    rec.interimResults = true
    rec.onstart = () => active.current === rec && setState('listening')
    rec.onresult = (e) => {
      if (active.current !== rec) return
      heard = Array.from(e.results, (r) => r[0].transcript).join(' ')
      write.current(joinSpoken(typed, heard))
    }
    rec.onerror = (e) => (failed = e.error)
    rec.onend = () => {
      if (active.current !== rec) return
      active.current = null
      setState('idle')
      if (heard.trim()) setMessage({ ok: true, text: 'Check the question, then press Ask.' })
      else if (failed !== 'aborted') setMessage({ ok: false, text: dictationError(failed || 'no-speech') })
    }
    setMessage(null)
    setState('starting')
    try {
      rec.start()
    } catch {
      active.current = null
      setState('idle')
      setMessage({ ok: false, text: dictationError() })
    }
  }, [])
  const clearMessage = useCallback(() => setMessage(null), [])

  return { state, message, start, stop, cancel, clearMessage }
}

const KEY = 'boundaryverse_read_aloud'

/** Reads answers aloud. Muted until the listener turns it on; the choice is remembered. */
export function useReader() {
  const [on, setOn] = useState(() => canRead && localStorage.getItem(KEY) === '1')
  const enabled = useRef(on)
  const silence = useCallback(() => canRead && window.speechSynthesis.cancel(), [])
  useEffect(() => silence, [silence])

  const say = useCallback((text) => {
    window.speechSynthesis.cancel()
    for (const s of sentences(text)) {
      const u = new SpeechSynthesisUtterance(s)
      u.lang = 'en-GB'
      window.speechSynthesis.speak(u)
    }
  }, [])
  const toggle = useCallback(() => {
    const next = !enabled.current
    enabled.current = next
    setOn(next)
    localStorage.setItem(KEY, next ? '1' : '0')
    if (next) say('Answers will be read aloud.') // iPhones only allow later speech if it first starts from a tap
    else silence()
  }, [say, silence])
  const read = useCallback((text) => enabled.current && say(text), [say])

  return { on, toggle, read, silence }
}
