import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export const QUALITY_PRESETS = {
  low: {
    label: 'Low',
    dpr: [1, 1],
    shadows: false,
    spectators: 140,
    particles: 40,
    antialias: false,
    floodlights: 2,
    is2D: false,
  },
  medium: {
    label: 'Medium',
    dpr: [1, 1.5],
    shadows: true,
    spectators: 420,
    particles: 100,
    antialias: true,
    floodlights: 4,
    is2D: false,
  },
  high: {
    label: 'High',
    dpr: [1, 2],
    shadows: true,
    spectators: 900,
    particles: 180,
    antialias: true,
    floodlights: 4,
    is2D: false,
  },
  ultra: {
    label: 'Ultra',
    dpr: [1.5, 2],
    shadows: true,
    spectators: 1600,
    particles: 300,
    antialias: true,
    floodlights: 4,
    is2D: false,
  },
  '2d': {
    label: '2D Fallback',
    dpr: [1, 1],
    shadows: false,
    spectators: 0,
    particles: 0,
    antialias: false,
    floodlights: 0,
    is2D: true,
  },
}

const STORAGE_KEY = 'krikbuzz_graphics_quality'

function detectWebGL() {
  if (typeof window === 'undefined') return true
  try {
    const canvas = document.createElement('canvas')
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    )
  } catch {
    return false
  }
}

function detectReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function defaultQuality(webglSupported) {
  if (!webglSupported) return '2d'
  if (typeof window !== 'undefined' && window.innerWidth < 768) return 'medium'
  return 'high'
}

const GraphicsContext = createContext(null)

export function GraphicsProvider({ children }) {
  const [webglSupported] = useState(() => detectWebGL())
  const [reducedMotion, setReducedMotion] = useState(() => detectReducedMotion())
  const [quality, setQualityState] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (saved && QUALITY_PRESETS[saved]) {
      return !webglSupported && saved !== '2d' ? '2d' : saved
    }
    return defaultQuality(webglSupported)
  })

  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e) => setReducedMotion(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  const setQuality = useCallback(
    (next) => {
      if (!QUALITY_PRESETS[next]) return
      const safe = !webglSupported && next !== '2d' ? '2d' : next
      setQualityState(safe)
      localStorage.setItem(STORAGE_KEY, safe)
    },
    [webglSupported]
  )

  const config = useMemo(() => {
    const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.high
    return {
      ...preset,
      key: quality,
      webglSupported,
      reducedMotion,
      use3D: webglSupported && !preset.is2D,
    }
  }, [quality, webglSupported, reducedMotion])

  return (
    <GraphicsContext.Provider value={{ quality, setQuality, config, presets: QUALITY_PRESETS }}>
      {children}
    </GraphicsContext.Provider>
  )
}

export function useGraphics() {
  const ctx = useContext(GraphicsContext)
  if (!ctx) throw new Error('useGraphics must be used inside GraphicsProvider')
  return ctx
}
