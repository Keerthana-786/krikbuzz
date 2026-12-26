import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float, Sparkles, Stars } from '@react-three/drei'
import { SceneShell } from './SceneShell'
import { useGraphics } from '../../context/GraphicsContext'

function SpinningCricketBall({ reducedMotion }) {
  const groupRef = useRef()
  useFrame((_, delta) => {
    if (!groupRef.current || reducedMotion) return
    groupRef.current.rotation.y += delta * 0.55
    groupRef.current.rotation.x += delta * 0.18
  })

  return (
    <Float speed={reducedMotion ? 0 : 1.6} rotationIntensity={0.25} floatIntensity={0.6}>
      <group ref={groupRef} position={[6, 1.5, -4]}>
        <mesh castShadow>
          <sphereGeometry args={[1.65, 32, 32]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.35} metalness={0.18} />
        </mesh>
        {/* White stitched seam */}
        <mesh rotation={[Math.PI / 2, 0.25, 0]}>
          <torusGeometry args={[1.66, 0.055, 12, 64]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.6} />
        </mesh>
        <mesh rotation={[Math.PI / 2, -0.25, 0]}>
          <torusGeometry args={[1.65, 0.035, 10, 64]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.6} />
        </mesh>
      </group>
    </Float>
  )
}

function FloodlightRing({ reducedMotion }) {
  const ringRef = useRef()
  const pillars = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2
      return [Math.cos(a) * 18, 0, Math.sin(a) * 18]
    })
  }, [])

  useFrame((_, delta) => {
    if (!ringRef.current || reducedMotion) return
    ringRef.current.rotation.y += delta * 0.04
  })

  return (
    <group ref={ringRef}>
      {/* Stadium turf horizon */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -5, 0]} receiveShadow>
        <circleGeometry args={[32, 64]} />
        <meshStandardMaterial color="#0b2e1e" roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.96, 0]}>
        <ringGeometry args={[17.8, 18.1, 64]} />
        <meshBasicMaterial color="#10b981" transparent opacity={0.55} />
      </mesh>

      {pillars.map(([x, y, z], idx) => (
        <group key={idx} position={[x, y, z]}>
          <mesh position={[0, -1, 0]}>
            <cylinderGeometry args={[0.15, 0.25, 8, 8]} />
            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 3.2, 0]}>
            <boxGeometry args={[1.6, 0.6, 0.4]} />
            <meshBasicMaterial color="#a7f3d0" />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function AmbientCricketBg({ accent = '#10b981' }) {
  const { config } = useGraphics()

  if (!config.use3D) {
    return (
      <div className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-br from-[#050a14] via-[#0a1326] to-[#061c17]" />
    )
  }

  return (
    <div className="pointer-events-none fixed inset-0 -z-10 opacity-75">
      <SceneShell camera={{ position: [0, 3.5, 17], fov: 48 }} background="#050a14">
        <ambientLight intensity={0.45} />
        <directionalLight position={[12, 18, 10]} intensity={1.3} color="#ecfdf5" />
        <pointLight position={[-10, 6, 8]} intensity={1.5} color={accent} />
        <Stars radius={65} depth={30} count={config.particles * 4} factor={3} fade speed={config.reducedMotion ? 0 : 0.4} />
        <Sparkles count={config.particles} scale={26} size={2.2} speed={config.reducedMotion ? 0 : 0.35} color={accent} opacity={0.45} />
        <SpinningCricketBall reducedMotion={config.reducedMotion} />
        <FloodlightRing reducedMotion={config.reducedMotion} />
      </SceneShell>
    </div>
  )
}
