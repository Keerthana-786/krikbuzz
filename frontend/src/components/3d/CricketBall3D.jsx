import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

/**
 * Computes a realistic 3D cricket ball trajectory from bowler release -> pitch bounce ->
 * striker bat -> outcome target (boundary for 4, over stands for 6, stumps for W, infield for 0/1/2/3).
 * Never modifies match score; strictly visualizes official backend ball events.
 */
function sampleTrajectory(ballEvent, t) {
  // Phase 1 (0.0 -> 0.42): Bowler release [0, 2.2, -10.2] -> bounce [0, 0.14, 5.5] -> bat [0, 0.78, 9.5]
  const release = new THREE.Vector3(0.45, 2.25, -10.2)
  const bounce = new THREE.Vector3(0.08, 0.14, 5.2)
  const bat = new THREE.Vector3(0, 0.78, 9.6)

  if (t <= 0.28) {
    const u = t / 0.28
    const pos = new THREE.Vector3().lerpVectors(release, bounce, u)
    pos.y += Math.sin(u * Math.PI) * 0.45
    return pos
  }
  if (t <= 0.42) {
    const u = (t - 0.28) / 0.14
    return new THREE.Vector3().lerpVectors(bounce, bat, u)
  }

  // Phase 2 (0.42 -> 1.0): Outcome after bat / stumps
  const u = (t - 0.42) / 0.58
  const batRuns = ballEvent?.bat_runs ?? 0
  const isWicket = Boolean(ballEvent?.wicket)
  const isWide = ballEvent?.extra_type === 'wide'

  if (isWicket) {
    // Ball crashes into stumps at z = 10.6 and deflects
    const stumps = new THREE.Vector3(0, 0.48, 10.65)
    const deflect = new THREE.Vector3(1.2, 0.2, 12.8)
    if (u < 0.25) {
      return new THREE.Vector3().lerpVectors(bat, stumps, u / 0.25)
    }
    const v = (u - 0.25) / 0.75
    const pos = new THREE.Vector3().lerpVectors(stumps, deflect, v)
    pos.y += Math.sin(v * Math.PI) * 0.65
    return pos
  }

  if (isWide) {
    const keeper = new THREE.Vector3(1.6, 0.85, 13.0)
    return new THREE.Vector3().lerpVectors(bat, keeper, u)
  }

  if (batRuns === 6) {
    // High soaring arc over the boundary stands
    const angle = ((ballEvent?.seq || 1) % 5 - 2) * 0.38
    const target = new THREE.Vector3(Math.sin(angle) * 44, 2.5, -Math.cos(angle) * 38)
    const pos = new THREE.Vector3().lerpVectors(bat, target, u)
    pos.y += Math.sin(u * Math.PI) * 14.5
    return pos
  }

  if (batRuns === 4) {
    // Fast skimming boundary shot to the rope (radius ~33)
    const angle = ((ballEvent?.seq || 2) % 7 - 3) * 0.42
    const target = new THREE.Vector3(Math.sin(angle) * 33, 0.14, -Math.cos(angle) * 31)
    const pos = new THREE.Vector3().lerpVectors(bat, target, Math.min(1, u * 1.1))
    pos.y = 0.14 + Math.abs(Math.sin(u * Math.PI * 3)) * 0.45 * (1 - u)
    return pos
  }

  if (batRuns >= 1) {
    // Infield / outfield drive
    const angle = ((ballEvent?.seq || 3) % 6 - 2.5) * 0.5
    const dist = 12 + batRuns * 4.5
    const target = new THREE.Vector3(Math.sin(angle) * dist, 0.14, 9.6 - Math.cos(angle) * dist)
    const pos = new THREE.Vector3().lerpVectors(bat, target, u)
    pos.y += Math.sin(u * Math.PI) * 1.1
    return pos
  }

  // Dot ball: defended near pitch
  const defend = new THREE.Vector3(-0.8, 0.14, 7.6)
  const pos = new THREE.Vector3().lerpVectors(bat, defend, u)
  pos.y += Math.sin(u * Math.PI) * 0.3
  return pos
}

export function CricketBall3D({ latestBall, ballTriggerKey, reducedMotion }) {
  const ballRef = useRef()
  const glowRef = useRef()
  const progressRef = useRef(1)

  useEffect(() => {
    if (ballTriggerKey > 0) {
      progressRef.current = 0
    }
  }, [ballTriggerKey])

  useFrame((_, delta) => {
    if (!ballRef.current) return

    if (progressRef.current < 1) {
      const speed = reducedMotion ? 1.8 : 0.68
      progressRef.current = Math.min(1, progressRef.current + delta * speed)
      const pos = sampleTrajectory(latestBall, progressRef.current)
      ballRef.current.position.copy(pos)
      ballRef.current.rotation.x += delta * 18
      ballRef.current.rotation.z += delta * 11
      if (glowRef.current) {
        glowRef.current.position.copy(pos)
        glowRef.current.visible = true
      }
    } else {
      // Idle resting ball at bowler's end
      ballRef.current.position.set(0.45, 0.15, -9.8)
      if (!reducedMotion) {
        ballRef.current.rotation.y += delta * 1.2
      }
      if (glowRef.current) {
        glowRef.current.visible = false
      }
    }
  })

  const ballColor = latestBall?.wicket
    ? '#f43f5e'
    : latestBall?.bat_runs === 6
    ? '#10b981'
    : latestBall?.bat_runs === 4
    ? '#38bdf8'
    : '#dc2626'

  return (
    <group>
      <group ref={ballRef} position={[0.45, 0.15, -9.8]}>
        <mesh castShadow>
          <sphereGeometry args={[0.14, 18, 18]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.35} metalness={0.2} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0.25, 0]}>
          <torusGeometry args={[0.142, 0.014, 8, 24]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>
      </group>
      <pointLight ref={glowRef} color={ballColor} intensity={2.2} distance={6} visible={false} />
    </group>
  )
}
