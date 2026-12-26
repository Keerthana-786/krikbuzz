import { Component, Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { useGraphics } from '../../context/GraphicsContext'

class WebGLErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback || null
    }
    return this.props.children
  }
}

export function Default2DFallback({ title = '3D Stadium View', subtitle = '2D Fallback Mode Active' }) {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#070d1b] via-[#0b192e] to-[#08241d]">
      <div className="pointer-events-none absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_50%_30%,rgba(16,185,129,0.28),transparent_60%)]" />
      <div className="relative text-center px-6">
        <div className="mx-auto mb-3 h-16 w-16 rounded-full border-2 border-emerald-400/40 bg-emerald-500/10 flex items-center justify-center">
          <div className="h-6 w-6 rounded-full bg-rose-500 shadow-lg shadow-rose-500/40" />
        </div>
        <p className="font-display text-sm font-bold text-white">{title}</p>
        <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
      </div>
    </div>
  )
}

export function SceneShell({
  children,
  camera = { position: [0, 22, 42], fov: 46, near: 0.1, far: 450 },
  className = 'h-full w-full',
  fallback,
  background = '#050a14',
}) {
  const { config } = useGraphics()

  if (!config.use3D) {
    return <div className={className}>{fallback || <Default2DFallback />}</div>
  }

  return (
    <div className={className}>
      <WebGLErrorBoundary fallback={fallback || <Default2DFallback subtitle="WebGL context unavailable — switched to 2D fallback" />}>
        <Canvas
          shadows={config.shadows}
          dpr={config.dpr}
          camera={camera}
          gl={{
            antialias: config.antialias,
            powerPreference: 'high-performance',
            alpha: true,
          }}
          onCreated={({ gl }) => {
            gl.setClearColor(background, 1)
          }}
        >
          <fog attach="fog" args={[background, 75, 220]} />
          <Suspense fallback={null}>{children}</Suspense>
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  )
}
