import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { CAMERA_MODES, LANDING, STATIONS } from '../../world/cameras'
import { BOUNDARY, CONTACT, ballAt, playback } from '../../world/matchPlay'
import { useWorld, world } from '../../world/worldStore'

const mix = THREE.MathUtils.lerp

/** Moves one camera between page stations and match angles, and yields to the user's own control. */
export function CameraController() {
  const { config } = useGraphics()
  const { camera, size } = useThree()
  const station = useWorld((s) => s.station)
  const mode = useWorld((s) => s.camera)
  const nonce = useWorld((s) => s.cameraNonce)
  const controls = useRef()
  const manual = useRef(false)
  const first = useRef(true)
  const now = useMemo(() => ({ look: new THREE.Vector3(0, 6, 0), fov: 50, sx: 0, sy: 0, track: 0 }), [])
  const want = useMemo(() => ({ pos: new THREE.Vector3(), look: new THREE.Vector3(), ball: new THREE.Vector3(), fov: 50 }), [])

  useEffect(() => {
    manual.current = false
  }, [station, mode, nonce])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05)
    const portrait = size.width / size.height < 1
    const desktop = size.width >= 1024
    const drift = config.reducedMotion ? 0 : clock.elapsedTime
    let shift = STATIONS[station]?.shift?.[desktop ? 0 : 1] || [0, 0]
    let speed = 2.4

    if (station === 'live') {
      if (world.get().immersive) shift = CENTRED
      else if (portrait && world.get().sheet) shift = ABOVE_SHEET
      const m = CAMERA_MODES[mode]
      want.pos.fromArray(m.pos)
      want.look.fromArray(m.look)
      want.fov = m.fov
      speed = 4.5
      // Pan with the ball once it is hit, the way a broadcast camera does
      const { play, t } = playback
      const chasing = play && t > CONTACT && m.follow && !config.reducedMotion && ballAt(play, t, want.ball)
      now.track = THREE.MathUtils.damp(now.track, chasing ? m.follow : 0, chasing ? 5 : 3, dt)
      if (chasing) now.lastBall = want.ball
      if (now.track > 0.01 && now.lastBall) {
        const far = Math.min(1, now.lastBall.distanceTo(want.look) / 60)
        want.look.lerp(now.lastBall, now.track * 0.85)
        if (mode === 'broadcast') want.fov = mix(want.fov, 24, far * now.track)
      }
    } else if (station === 'home') {
      const p = world.get().scroll * (LANDING.length - 1)
      const i = Math.min(LANDING.length - 2, Math.floor(p))
      const u = THREE.MathUtils.smoothstep(p - i, 0, 1)
      const a = LANDING[i]
      const b = LANDING[i + 1]
      want.pos.fromArray(a.pos).lerp(want.ball.fromArray(b.pos), u)
      want.look.fromArray(a.look).lerp(want.ball.fromArray(b.look), u)
      want.fov = mix(a.fov, b.fov, u)
      want.pos.x += Math.sin(drift * 0.12) * 1.6
      want.pos.y += Math.sin(drift * 0.17) * 0.35
      speed = 3.2
    } else {
      const s = STATIONS[station] || STATIONS.profile
      want.pos.fromArray(s.pos)
      want.look.fromArray(s.look)
      want.fov = s.fov
      want.pos.x += Math.sin(drift * 0.16) * 0.45
      want.pos.y += Math.sin(drift * 0.21) * 0.12
    }

    // Tall screens see a narrow slice, so widen the lens to keep the subject in frame
    if (portrait) want.fov = Math.min(88, want.fov * (station === 'live' && mode !== 'aerial' ? 1.45 : station === 'home' ? 1.5 : 1.75))

    const k = first.current || config.reducedMotion ? 1 : 1 - Math.exp(-speed * dt)
    first.current = false
    now.sx = mix(now.sx, shift[0], k)
    now.sy = mix(now.sy, shift[1], k)

    if (manual.current && controls.current) {
      // Keep a hand-steered camera inside the ground and above the turf
      const c = controls.current
      const limit = camera.position.y > 60 ? 1.7 : 1.32
      const r = Math.hypot(camera.position.x / BOUNDARY.x, camera.position.z / BOUNDARY.z)
      if (r > limit) {
        camera.position.x *= limit / r
        camera.position.z *= limit / r
      }
      camera.position.y = Math.max(0.6, camera.position.y)
      c.target.clamp(LIMIT_MIN, LIMIT_MAX)
      now.look.copy(c.target)
    } else {
      camera.position.lerp(want.pos, k)
      now.look.lerp(want.look, now.track > 0.01 ? Math.max(k, 1 - Math.exp(-7 * dt)) : k)
      now.fov = mix(now.fov, want.fov, k)
      camera.lookAt(now.look)
      controls.current?.target.copy(now.look)
    }
    camera.fov = now.fov
    camera.setViewOffset(size.width, size.height, -now.sx * size.width, now.sy * size.height, size.width, size.height)
  })

  return (
    <OrbitControls
      ref={controls}
      enabled={station === 'live'}
      enableDamping={!config.reducedMotion}
      dampingFactor={0.08}
      minDistance={2.5}
      maxDistance={130}
      maxPolarAngle={Math.PI / 2 - 0.02}
      onStart={() => (manual.current = true)}
    />
  )
}

const CENTRED = [0, 0.05]
const ABOVE_SHEET = [0, 0.31]
const LIMIT_MIN = new THREE.Vector3(-60, 0, -56)
const LIMIT_MAX = new THREE.Vector3(60, 20, 56)
