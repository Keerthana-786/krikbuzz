import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGraphics } from '../../context/GraphicsContext'
import { advancePlayback } from '../../world/matchPlay'
import { CameraController } from './CameraController'
import { CricketBall3D } from './CricketBall3D'
import { CricketPlayers } from './CricketPlayers'
import { Interactive3DWidgets } from './Interactive3DWidgets'
import { SceneShell } from './SceneShell'
import { StadiumLighting } from './StadiumLighting'
import { StadiumScene } from './StadiumScene'

/** One clock for every delivery, advanced before anything reads it. */
function Conductor({ onReady }) {
  const { config } = useGraphics()
  const frames = useRef(0)
  useFrame((_, dt) => {
    advancePlayback(Math.min(dt, 0.1), config.reducedMotion)
    // The first frames compile shaders; lift the curtain once the ground is really on screen
    if (++frames.current === 3) onReady?.()
  })
  return null
}

/** Default export so the whole three.js bundle loads lazily, after the page is usable. */
export default function World({ onReady }) {
  return (
    <SceneShell>
      <Conductor onReady={onReady} />
      <StadiumLighting />
      <StadiumScene />
      <CricketPlayers />
      <CricketBall3D />
      <Interactive3DWidgets />
      <CameraController />
    </SceneShell>
  )
}
