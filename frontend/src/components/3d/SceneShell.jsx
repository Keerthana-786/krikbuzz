import { Component, Suspense, useCallback, useEffect, useState } from 'react'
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

/**
 * Lets the graphics driver compile every shader in the background before the first frame. Drawing
 * straight away would freeze the whole page, score included, for seconds on a first visit.
 */
function Warmup({ onDone }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    const started = performance.now()
    const materials = [...gl.compile(scene, camera)]
    let timer
    const check = () => {
      // A material can be replaced while it compiles, and then has no program to wait for
      const waiting = materials.some((m) => gl.properties.get(m).currentProgram?.isReady() === false)
      if (waiting && performance.now() - started < 8000) timer = setTimeout(check, 30)
      else onDone()
    }
    timer = setTimeout(check, 30)
    return () => clearTimeout(timer)
  }, [gl, scene, camera, onDone])
  return null
}

/** The single full-screen canvas. It stays mounted across every route. */
export function SceneShell({ children }) {
  const { config, stepDown, webglFailed } = useGraphics()
  const [scale, setScale] = useState(1) // fine-grained resolution scaling between tier changes
  const [warm, setWarm] = useState(false)
  const onWarm = useCallback(() => setWarm(true), [])
  const dpr = Math.min(window.devicePixelRatio || 1, config.dpr) * scale

  return (
    <SceneBoundary onFail={webglFailed}>
      <Canvas
        key={config.antialias ? 'aa' : 'no-aa'}
        className="!fixed inset-0"
        style={{ touchAction: 'pan-y' }}
        shadows={config.shadowMap ? { type: THREE.PCFSoftShadowMap } : false}
        dpr={dpr}
        frameloop={warm ? 'always' : 'never'}
        camera={{ position: [0, 8.5, -66], fov: 52, near: 0.3, far: 900 }}
        gl={{ antialias: config.antialias, powerPreference: 'high-performance', toneMappingExposure: 1.12 }}
        onCreated={({ gl, scene }) => {
          gl.debug.checkShaderErrors = import.meta.env.DEV // reading the logs forces the driver to finish at once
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
        <Suspense fallback={null}>
          {children}
          {!warm && <Warmup onDone={onWarm} />}
        </Suspense>
      </Canvas>
    </SceneBoundary>
  )
}
