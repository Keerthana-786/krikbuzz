import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'

export const CAMERA_PRESETS = {
  aerial: { label: 'Aerial', position: [0, 44, 52], target: [0, 0, 0] },
  broadcast: { label: 'Broadcast', position: [14, 15, 34], target: [0, 1.5, 2] },
  pitch: { label: 'Pitch', position: [4.5, 2.6, 13], target: [0, 1.2, -4] },
  bowler: { label: 'Bowler', position: [1.4, 2.5, -17.5], target: [0, 1.1, 10] },
  batsman: { label: 'Batsman', position: [-0.8, 2.1, 14.5], target: [0, 1.3, -10] },
  boundary: { label: 'Boundary', position: [-34, 6.5, -12], target: [0, 1.2, 4] },
}

export function CameraController({ cameraMode = 'broadcast', autoOrbit = false, reducedMotion = false }) {
  const { camera } = useThree()
  const controlsRef = useRef()
  const targetPos = useRef(new THREE.Vector3(...CAMERA_PRESETS.broadcast.position))
  const targetLook = useRef(new THREE.Vector3(...CAMERA_PRESETS.broadcast.target))
  const isTransitioning = useRef(false)

  useEffect(() => {
    const preset = CAMERA_PRESETS[cameraMode] || CAMERA_PRESETS.broadcast
    targetPos.current.set(...preset.position)
    targetLook.current.set(...preset.target)
    isTransitioning.current = true
  }, [cameraMode])

  useFrame(({ clock }, delta) => {
    if (autoOrbit && !reducedMotion && !isTransitioning.current) {
      const t = clock.getElapsedTime() * 0.14
      camera.position.x = Math.sin(t) * 44
      camera.position.z = Math.cos(t) * 44
      camera.position.y = 24 + Math.sin(t * 0.7) * 4
      camera.lookAt(0, 1.5, 0)
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 1.5, 0)
        controlsRef.current.update()
      }
      return
    }

    if (isTransitioning.current) {
      const alpha = reducedMotion ? 1 : Math.min(1, delta * 3.8)
      camera.position.lerp(targetPos.current, alpha)
      if (controlsRef.current) {
        controlsRef.current.target.lerp(targetLook.current, alpha)
        controlsRef.current.update()
      }
      if (camera.position.distanceTo(targetPos.current) < 0.18) {
        isTransitioning.current = false
      }
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      enableDamping
      dampingFactor={0.07}
      minDistance={6}
      maxDistance={95}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        isTransitioning.current = false
      }}
    />
  )
}
