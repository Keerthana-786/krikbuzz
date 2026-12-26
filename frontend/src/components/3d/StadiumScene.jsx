import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { StadiumLighting } from './StadiumLighting'
import { CAMERA_PRESETS, CameraController } from './CameraController'
import { CricketBall3D } from './CricketBall3D'
import { CricketPlayers } from './CricketPlayers'

export { CAMERA_PRESETS }

function Stumps({ z, scatter = false, reducedMotion = false }) {
  const bail1 = useRef()
  const bail2 = useRef()
  const midStump = useRef()

  useFrame((_, delta) => {
    if (!scatter || reducedMotion) {
      if (midStump.current) midStump.current.rotation.x = 0
      if (bail1.current) bail1.current.position.set(-0.08, 0.73, 0)
      if (bail2.current) bail2.current.position.set(0.08, 0.73, 0)
      return
    }
    if (midStump.current) {
      midStump.current.rotation.x = THREE.MathUtils.lerp(midStump.current.rotation.x, 0.55, delta * 8)
    }
    if (bail1.current) {
      bail1.current.position.y = THREE.MathUtils.lerp(bail1.current.position.y, 1.4, delta * 5)
      bail1.current.position.z = THREE.MathUtils.lerp(bail1.current.position.z, 0.9, delta * 5)
    }
    if (bail2.current) {
      bail2.current.position.y = THREE.MathUtils.lerp(bail2.current.position.y, 1.25, delta * 5)
      bail2.current.position.x = THREE.MathUtils.lerp(bail2.current.position.x, 0.6, delta * 5)
    }
  })

  return (
    <group position={[0, 0, z]}>
      <mesh position={[-0.14, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.72, 8]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh ref={midStump} position={[0, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.72, 8]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position={[0.14, 0.36, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.72, 8]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh ref={bail1} position={[-0.08, 0.73, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.014, 0.014, 0.13, 6]} />
        <meshStandardMaterial color="#fbbf24" />
      </mesh>
      <mesh ref={bail2} position={[0.08, 0.73, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.014, 0.014, 0.13, 6]} />
        <meshStandardMaterial color="#fbbf24" />
      </mesh>
    </group>
  )
}

function InstancedSpectators({ count, excited, reducedMotion }) {
  const meshRef = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])

  const seats = useMemo(() => {
    const arr = []
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 7) * 0.03
      const tier = i % 3
      const radius = 43.2 + tier * 2.1 + (i % 2) * 0.5
      const y = 3.2 + tier * 2.3
      const color = new THREE.Color().setHSL(((i * 37) % 360) / 360, 0.55, 0.52)
      arr.push({
        x: Math.cos(angle) * radius,
        y,
        z: Math.sin(angle) * radius,
        phase: (i % 19) * 0.4,
        color,
      })
    }
    return arr
  }, [count])

  useEffect(() => {
    if (!meshRef.current) return
    seats.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      meshRef.current.setMatrixAt(i, dummy.matrix)
      meshRef.current.setColorAt(i, s.color)
    })
    meshRef.current.instanceMatrix.needsUpdate = true
    if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true
  }, [seats, dummy])

  useFrame(({ clock }) => {
    if (!meshRef.current || reducedMotion || count === 0) return
    const t = clock.getElapsedTime()
    const amp = excited ? 0.36 : 0.08
    const freq = excited ? 6.5 : 1.8
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i]
      dummy.position.set(s.x, s.y + Math.abs(Math.sin(t * freq + s.phase)) * amp, s.z)
      dummy.updateMatrix()
      meshRef.current.setMatrixAt(i, dummy.matrix)
    }
    meshRef.current.instanceMatrix.needsUpdate = true
  })

  if (count === 0) return null
  return (
    <instancedMesh ref={meshRef} args={[null, null, count]} frustumCulled>
      <capsuleGeometry args={[0.24, 0.48, 4, 6]} />
      <meshStandardMaterial roughness={0.65} />
    </instancedMesh>
  )
}

export function StadiumScene({
  match,
  latestBall,
  ballTriggerKey,
  cameraMode = 'broadcast',
  autoOrbit = false,
  showHudScoreboard = true,
}) {
  const { config } = useGraphics()
  const excited = Boolean(latestBall && (latestBall.wicket || latestBall.bat_runs >= 4))

  const adBoards = useMemo(() => {
    return Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2
      return {
        pos: [Math.cos(a) * 38.5, 0.65, Math.sin(a) * 38.5],
        rotY: -a + Math.PI / 2,
        color: i % 2 === 0 ? '#065f46' : '#92400e',
      }
    })
  }, [])

  return (
    <>
      <StadiumLighting />

      {/* Natural Cricket Outfield Turf */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[40, 64]} />
        <meshStandardMaterial color="#134e2a" roughness={0.92} />
      </mesh>
      {[12, 22, 31].map((r, i) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]} receiveShadow>
          <ringGeometry args={[r, r + 4.2, 64]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#165a31' : '#104425'} roughness={0.92} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[17.8, 18.0, 64]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.45} />
      </mesh>

      {/* Boundary Rope */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <torusGeometry args={[35.5, 0.16, 8, 96]} />
        <meshStandardMaterial color="#d4af37" emissive="#b45309" emissiveIntensity={0.25} />
      </mesh>

      {/* 22-Yard Pitch & Creases */}
      <mesh position={[0, 0.02, 0]} receiveShadow>
        <boxGeometry args={[3.05, 0.04, 22.5]} />
        <meshStandardMaterial color="#c2a375" roughness={0.85} />
      </mesh>
      {[9.4, -9.4, 10.6, -10.6].map((z, idx) => (
        <mesh key={idx} position={[0, 0.045, z]}>
          <boxGeometry args={[2.8, 0.01, 0.06]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
      ))}

      <Stumps z={10.65} scatter={Boolean(latestBall?.wicket)} reducedMotion={config.reducedMotion} />
      <Stumps z={-10.65} scatter={false} reducedMotion={config.reducedMotion} />

      {/* Perimeter LED Ad Boards */}
      {adBoards.map((b, i) => (
        <mesh key={i} position={b.pos} rotation={[0, b.rotY, 0]}>
          <boxGeometry args={[10.5, 1.25, 0.35]} />
          <meshStandardMaterial color={b.color} emissive={b.color} emissiveIntensity={0.25} roughness={0.45} />
        </mesh>
      ))}

      {/* Multi-Tier Spectator Stands & Roof Canopy */}
      {[
        { rTop: 43, rBot: 40, h: 4.2, y: 2.1, col: '#111827' },
        { rTop: 48, rBot: 43.2, h: 4.8, y: 5.5, col: '#1f2937' },
        { rTop: 52, rBot: 48.2, h: 2.4, y: 9.2, col: '#0b1120' },
      ].map((t, i) => (
        <mesh key={i} position={[0, t.y, 0]} receiveShadow>
          <cylinderGeometry args={[t.rTop, t.rBot, t.h, 48, 1, true]} />
          <meshStandardMaterial color={t.col} side={THREE.DoubleSide} roughness={0.82} />
        </mesh>
      ))}
      <mesh position={[0, 12.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[49, 2.2, 8, 48]} />
        <meshStandardMaterial color="#0b1324" metalness={0.5} roughness={0.45} />
      </mesh>

      {/* Giant 3D Stadium Scoreboard */}
      <group position={[0, 14.5, -49]}>
        <mesh>
          <boxGeometry args={[20, 7.5, 0.9]} />
          <meshStandardMaterial color="#090d16" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.48]}>
          <planeGeometry args={[19, 6.6]} />
          <meshBasicMaterial color="#0b1715" />
        </mesh>
        {showHudScoreboard && match && (
          <Html position={[0, 0, 0.55]} transform distanceFactor={36} center zIndexRange={[1, 0]}>
            <div className="pointer-events-none w-72 rounded-xl border border-amber-400/50 bg-[#0b111d]/95 px-4 py-3 text-center shadow-2xl">
              <div className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                {match.team_a_short} vs {match.team_b_short} · {match.status?.toUpperCase()}
              </div>
              <div className="mt-1 font-display text-3xl font-bold text-white tabular-nums">
                {match.score?.runs ?? 0}/{match.score?.wickets ?? 0}
                <span className="ml-2 text-base text-slate-300">({match.score?.overs ?? '0.0'})</span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-emerald-300">
                CRR {(match.score?.run_rate ?? 0).toFixed(2)}
                {match.score?.target ? ` · TARGET ${match.score.target}` : ''}
              </div>
            </div>
          </Html>
        )}
      </group>

      <InstancedSpectators count={config.spectators} excited={excited} reducedMotion={config.reducedMotion} />

      <CricketPlayers
        latestBall={latestBall}
        ballTriggerKey={ballTriggerKey}
        reducedMotion={config.reducedMotion}
      />
      <CricketBall3D
        latestBall={latestBall}
        ballTriggerKey={ballTriggerKey}
        reducedMotion={config.reducedMotion}
      />

      <CameraController cameraMode={cameraMode} autoOrbit={autoOrbit} reducedMotion={config.reducedMotion} />
    </>
  )
}
