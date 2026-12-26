import { Component, Suspense, useEffect, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'

class SceneBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.error('3D scene stopped, switching to 2D:', error)
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Reports a lost GPU context that the browser does not restore. */
function ContextGuard({ onFail }) {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    let timer
    const lost = (e) => {
      e.preventDefault() // allow the browser to restore it
      timer = setTimeout(onFail, 4000)
    }
    const restored = () => clearTimeout(timer)
    const el = gl.domElement
    el.addEventListener('webglcontextlost', lost)
    el.addEventListener('webglcontextrestored', restored)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('webglcontextlost', lost)
      el.removeEventListener('webglcontextrestored', restored)
    }
  }, [gl, onFail])
  return null
}

/** The single full-screen canvas. It stays mounted across every route. */
export function SceneShell({ children }) {
  const { config, stepDown, webglFailed } = useGraphics()
  const [scale, setScale] = useState(1) // fine-grained resolution scaling between tier changes
  const dpr = Math.min(window.devicePixelRatio || 1, config.dpr) * scale

  return (
    <SceneBoundary onFail={webglFailed}>
      <Canvas
        key={config.antialias ? 'aa' : 'no-aa'}
        className="!fixed inset-0"
        style={{ touchAction: 'pan-y' }}
        shadows={config.shadowMap ? { type: THREE.PCFSoftShadowMap } : false}
        dpr={dpr}
        camera={{ position: [0, 8.5, -66], fov: 52, near: 0.3, far: 900 }}
        gl={{ antialias: config.antialias, powerPreference: 'high-performance', toneMappingExposure: 1.12 }}
        onCreated={({ scene }) => {
          scene.fog = new THREE.Fog('#141d1c', 130, 520)
        }}
      >
        <PerformanceMonitor
          bounds={() => [42, 58]}
          flipflops={4}
          onDecline={() => {
            if (scale > 0.75) setScale((s) => Math.max(0.7, s - 0.15))
            else stepDown()
          }}
          onIncline={() => setScale((s) => Math.min(1, s + 0.1))}
        />
        <ContextGuard onFail={webglFailed} />
        <Suspense fallback={null}>{children}</Suspense>
      </Canvas>
    </SceneBoundary>
  )
}
