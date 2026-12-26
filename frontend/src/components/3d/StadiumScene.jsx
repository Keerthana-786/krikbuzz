import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html, OrbitControls, Stars } from '@react-three/drei'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { CricketBall3D } from './CricketBall3D'
import { CricketPlayers } from './CricketPlayers'

export const CAMERA_PRESETS = {
  aerial: { label: 'Aerial', position: [0, 44, 52], target: [0, 0, 0] },
  broadcast: { label: 'Broadcast', position: [14, 15, 34], target: [0, 1.5, 2] },
  pitch: { label: 'Pitch', position: [4.5, 2.6, 13], target: [0, 1.2, -4] },
  bowler: { label: 'Bowler', position: [1.4, 2.5, -17.5], target: [0, 1.1, 10] },
  batsman: { label: 'Batsman', position: [-0.8, 2.1, 14.5], target: [0, 1.3, -10] },
  boundary: { label: 'Boundary', position: [-34, 6.5, -12], target: [0, 1.2, 4] },
}

function CameraRig({ cameraMode, autoOrbit, reducedMotion }) {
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
      const color = new THREE.Color().setHSL(((i * 37) % 360) / 360, 0.65, 0.55)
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

function FloodlightTower({ position, rotationY }) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 14, 0]} castShadow>
        <cylinderGeometry args={[0.45, 0.85, 28, 10]} />
        <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 28.5, 0]}>
        <boxGeometry args={[6.4, 2.8, 0.8]} />
        <meshStandardMaterial color="#0f172a" metalness={0.6} />
      </mesh>
      <mesh position={[0, 28.5, 0.45]}>
        <planeGeometry args={[5.8, 2.2]} />
        <meshBasicMaterial color="#ecfdf5" />
      </mesh>
      {/* Volumetric light beam */}
      <mesh position={[0, 17, 13]} rotation={[0.72, 0, 0]}>
        <coneGeometry args={[12, 26, 16, 1, true]} />
        <meshBasicMaterial color="#a7f3d0" transparent opacity={0.045} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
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
        color: i % 2 === 0 ? '#059669' : '#0284c7',
      }
    })
  }, [])

  const towers = useMemo(() => {
    const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]
    return angles.slice(0, config.floodlights).map((a) => ({
      pos: [Math.cos(a) * 53, 0, Math.sin(a) * 53],
      rotY: -a - Math.PI / 2,
    }))
  }, [config.floodlights])

  return (
    <>
      <ambientLight intensity={0.42} />
      <directionalLight
        position={[24, 38, 18]}
        intensity={1.35}
        castShadow={config.shadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        color="#f8fafc"
      />
      <pointLight position={[0, 26, 0]} intensity={1.1} color="#d1fae5" distance={90} />

      <Stars radius={120} depth={45} count={config.particles * 5} factor={3.2} fade speed={config.reducedMotion ? 0 : 0.3} />

      {/* Ground / Outfield Grass */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[40, 64]} />
        <meshStandardMaterial color="#0f4c2e" roughness={0.92} />
      </mesh>
      {/* Mowed grass concentric rings */}
      {[12, 22, 31].map((r, i) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]} receiveShadow>
          <ringGeometry args={[r, r + 4.2, 64]} />
          <meshStandardMaterial color={i % 2 === 0 ? '#135b37' : '#0d4429'} roughness={0.92} />
        </mesh>
      ))}
      {/* 30-yard inner circle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <ringGeometry args={[17.8, 18.0, 64]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.45} />
      </mesh>

      {/* Boundary Rope */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <torusGeometry args={[35.5, 0.16, 8, 96]} />
        <meshStandardMaterial color="#10b981" emissive="#059669" emissiveIntensity={0.35} />
      </mesh>

      {/* 22-Yard Central Pitch */}
      <mesh position={[0, 0.02, 0]} receiveShadow>
        <boxGeometry args={[3.05, 0.04, 22.5]} />
        <meshStandardMaterial color="#c2a375" roughness={0.85} />
      </mesh>
      {/* Crease Markings */}
      {[9.4, -9.4, 10.6, -10.6].map((z, idx) => (
        <mesh key={idx} position={[0, 0.045, z]}>
          <boxGeometry args={[2.8, 0.01, 0.06]} />
          <meshBasicMaterial color="#f8fafc" />
        </mesh>
      ))}

      {/* Stumps */}
      <Stumps z={10.65} scatter={Boolean(latestBall?.wicket)} reducedMotion={config.reducedMotion} />
      <Stumps z={-10.65} scatter={false} reducedMotion={config.reducedMotion} />

      {/* Perimeter LED Ad Boards */}
      {adBoards.map((b, i) => (
        <mesh key={i} position={b.pos} rotation={[0, b.rotY, 0]}>
          <boxGeometry args={[10.5, 1.25, 0.35]} />
          <meshStandardMaterial color={b.color} emissive={b.color} emissiveIntensity={0.35} roughness={0.4} />
        </mesh>
      ))}

      {/* Multi-tier Stadium Seating Bowl */}
      {[
        { rTop: 43, rBot: 40, h: 4.2, y: 2.1, col: '#0f172a' },
        { rTop: 48, rBot: 43.2, h: 4.8, y: 5.5, col: '#1e293b' },
        { rTop: 52, rBot: 48.2, h: 2.4, y: 9.2, col: '#09111f' },
      ].map((t, i) => (
        <mesh key={i} position={[0, t.y, 0]} receiveShadow>
          <cylinderGeometry args={[t.rTop, t.rBot, t.h, 48, 1, true]} />
          <meshStandardMaterial color={t.col} side={THREE.DoubleSide} roughness={0.8} />
        </mesh>
      ))}

      {/* Stadium Roof Ring Canopy */}
      <mesh position={[0, 12.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[49, 2.2, 8, 48]} />
        <meshStandardMaterial color="#0b1324" metalness={0.5} roughness={0.45} />
      </mesh>

      {/* Giant 3D Stadium Scoreboard Screen */}
      <group position={[0, 14.5, -49]}>
        <mesh>
          <boxGeometry args={[20, 7.5, 0.9]} />
          <meshStandardMaterial color="#020617" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.48]}>
          <planeGeometry args={[19, 6.6]} />
          <meshBasicMaterial color="#06181a" />
        </mesh>
        {showHudScoreboard && match && (
          <Html position={[0, 0, 0.55]} transform distanceFactor={36} center zIndexRange={[1, 0]}>
            <div className="pointer-events-none w-72 rounded-xl border border-emerald-400/50 bg-[#050c17]/95 px-4 py-3 text-center shadow-2xl">
              <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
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

      {/* Floodlight Towers */}
      {towers.map((tw, idx) => (
        <FloodlightTower key={idx} position={tw.pos} rotationY={tw.rotY} />
      ))}

      {/* Instanced Spectators */}
      <InstancedSpectators count={config.spectators} excited={excited} reducedMotion={config.reducedMotion} />

      {/* 3D Players & 3D Cricket Ball */}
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

      <CameraRig cameraMode={cameraMode} autoOrbit={autoOrbit} reducedMotion={config.reducedMotion} />
    </>
  )
}
