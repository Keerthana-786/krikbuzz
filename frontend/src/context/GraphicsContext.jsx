import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

export const QUALITY_PRESETS = {
  low: { label: 'Low', dpr: 1, shadowMap: 0, crowd: 1400, fillLights: 1, antialias: false, trail: 8, detail: 0 },
  medium: { label: 'Medium', dpr: 1.5, shadowMap: 1024, crowd: 4200, fillLights: 2, antialias: true, trail: 14, detail: 1 },
  high: { label: 'High', dpr: 2, shadowMap: 2048, crowd: 9000, fillLights: 3, antialias: true, trail: 20, detail: 2 },
  ultra: { label: 'Ultra', dpr: 2, shadowMap: 4096, crowd: 17000, fillLights: 3, antialias: true, trail: 28, detail: 2 },
}
export const QUALITY_OPTIONS = [
  ['auto', 'Auto'],
  ...Object.entries(QUALITY_PRESETS).map(([k, p]) => [k, p.label]),
  ['2d', '2D (no WebGL)'],
]

const TIERS = Object.keys(QUALITY_PRESETS)
const STORAGE_KEY = 'boundaryverse_quality'

function detectWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext() // free the probe context straight away
    return true
  } catch {
    return false
  }
}

/** First guess for "auto"; frame timing then steps it down if the device struggles. */
function guessTier() {
  const touch = window.matchMedia('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency || 4
  const memory = navigator.deviceMemory || 8
  if (touch) return cores >= 6 && memory >= 4 ? 'medium' : 'low'
  return cores >= 8 && memory >= 8 ? 'high' : 'medium'
}

const GraphicsContext = createContext(null)

export function GraphicsProvider({ children }) {
  const [webgl, setWebgl] = useState(detectWebGL)
  const [autoTier, setAutoTier] = useState(guessTier)
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  const [quality, setQualityState] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    return QUALITY_OPTIONS.some(([k]) => k === saved) ? saved : 'auto'
  })

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (e) => setReducedMotion(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const setQuality = useCallback((next) => {
    if (!QUALITY_OPTIONS.some(([k]) => k === next)) return
    setQualityState(next)
    localStorage.setItem(STORAGE_KEY, next)
  }, [])

  /** Called by the frame monitor. Only "auto" adapts; an explicit choice is respected. */
  const stepDown = useCallback(() => {
    setAutoTier((t) => TIERS[Math.max(0, TIERS.indexOf(t) - 1)])
  }, [])
  /** The GPU context was lost or never created: keep the app usable in 2D. */
  const webglFailed = useCallback(() => setWebgl(false), [])

  const value = useMemo(() => {
    const tier = quality === 'auto' ? autoTier : quality
    const use3D = webgl && quality !== '2d'
    return {
      quality,
      setQuality,
      stepDown,
      webglFailed,
      config: { ...(QUALITY_PRESETS[tier] || QUALITY_PRESETS.low), tier, use3D, webgl, reducedMotion },
    }
  }, [quality, autoTier, webgl, reducedMotion, setQuality, stepDown, webglFailed])

  return <GraphicsContext.Provider value={value}>{children}</GraphicsContext.Provider>
}

export function useGraphics() {
  const ctx = useContext(GraphicsContext)
  if (!ctx) throw new Error('useGraphics must be used inside GraphicsProvider')
  return ctx
}
