import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { ballAt, playback } from '../../world/matchPlay'
import { canvasTexture, drawText, leatherTexture } from '../../world/textures'

/** A stitched leather ball of unit radius, used for the landing hero and the pods. */
export function LeatherBall({ detail = 1, branded = true, ...props }) {
  const { grain, stamp, stitches } = useMemo(() => {
    const grain = leatherTexture()
    const stamp = canvasTexture(1024, 512, (c, w, h) => {
      c.fillStyle = '#8f1d1b'
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 500; i++) {
        c.fillStyle = Math.random() < 0.5 ? 'rgba(60,8,8,.10)' : 'rgba(190,60,50,.08)'
        c.beginPath()
        c.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 50, 4 + Math.random() * 14, Math.random() * 3, 0, 7)
        c.fill()
      }
      if (branded)
        for (const x of [0.25, 0.75]) {
          drawText(c, 'BOUNDARYVERSE', x * w, h * 0.3, { size: 46, weight: 700, color: '#dcb65c', spacing: '3px' })
          drawText(c, 'STEP INSIDE THE GAME', x * w, h * 0.3 + 38, { size: 20, color: '#c79f4d', spacing: '3px' })
        }
    })
    const count = detail > 0 ? 88 : 48
    const stitches = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.0085, 0.05, 2, 5),
      new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.8 }),
      count * 4
    )
    const o = new THREE.Object3D()
    ;[-0.115, -0.045, 0.045, 0.115].forEach((y, row) => {
      for (let i = 0; i < count; i++) {
        const a = ((i + (row % 2) * 0.5) / count) * Math.PI * 2
        const r = Math.sqrt(1 - y * y) + 0.006
        o.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
        o.rotation.set(0, -a, 0)
        o.rotateX(row < 2 ? 0.7 : -0.7)
        o.updateMatrix()
        stitches.setMatrixAt(row * count + i, o.matrix)
      }
    })
    return { grain, stamp, stitches }
  }, [detail, branded])
  useEffect(
    () => () => {
      grain.dispose()
      stamp.dispose()
      stitches.geometry.dispose()
      stitches.material.dispose()
      stitches.dispose()
    },
    [grain, stamp, stitches]
  )
  const seg = detail > 0 ? 64 : 32
  return (
    <group {...props}>
      <mesh castShadow>
        <sphereGeometry args={[1, seg, seg / 2]} />
        <meshPhysicalMaterial map={stamp} bumpMap={grain} bumpScale={1.4} roughness={0.42} clearcoat={0.5} clearcoatRoughness={0.35} />
      </mesh>
      {/* The raised join between the two halves */}
      <mesh rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.997, 0.016, 8, 96]} />
        <meshStandardMaterial color="#6e1413" roughness={0.7} />
      </mesh>
      <primitive object={stitches} dispose={null} />
    </group>
  )
}

/** The match ball: follows the choreography of the latest official delivery, with a short trail. */
export function CricketBall3D() {
  const { config } = useGraphics()
  const ball = useRef()
  const trail = useMemo(() => {
    const m = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color: '#f3d489', transparent: true, opacity: 0.32, depthWrite: false }),
      config.trail
    )
    m.frustumCulled = false
    m.count = 0
    m.history = []
    return m
  }, [config.trail])
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), o: new THREE.Object3D() }), [])

  useFrame(({ camera }, dt) => {
    const { play, t } = playback
    const visible = play && ballAt(play, t, tmp.p)
    ball.current.visible = Boolean(visible)
    if (!visible) {
      trail.count = 0
      trail.history.length = 0
      return
    }
    // Real size is 7 cm. From the stands that is under a pixel, so hold a minimum on-screen size.
    const seen = camera.position.distanceTo(tmp.p) * Math.tan((camera.fov * Math.PI) / 360)
    const r = Math.max(0.045, seen * 0.0075)
    ball.current.position.copy(tmp.p).setY(Math.max(tmp.p.y, r))
    ball.current.scale.setScalar(r)
    ball.current.rotation.x -= dt * 22
    if (config.reducedMotion) return
    trail.history.unshift(ball.current.position.clone())
    if (trail.history.length > config.trail) trail.history.pop()
    trail.history.forEach((h, i) => {
      tmp.o.position.copy(h)
      tmp.o.scale.setScalar(r * 0.8 * (1 - i / config.trail))
      tmp.o.updateMatrix()
      trail.setMatrixAt(i, tmp.o.matrix)
    })
    trail.count = trail.history.length
    trail.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <mesh ref={ball} visible={false} castShadow>
        <sphereGeometry args={[1, 16, 12]} />
        {/* White ball: these are floodlit T20 matches */}
        <meshStandardMaterial color="#fbf8ef" roughness={0.4} emissive="#fff3d0" emissiveIntensity={0.35} />
      </mesh>
      <primitive object={trail} />
    </>
  )
}
