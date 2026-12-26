import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Float, Html, OrbitControls, Sparkles } from '@react-three/drei'
import * as THREE from 'three'
import { SceneShell, Default2DFallback } from './SceneShell'
import { useGraphics } from '../../context/GraphicsContext'

/* -------------------------------------------------------------------------- */
/* 1. 3D PREDICTION ARENA (0-5, 6-10, 11+ Floating Interactive 3D Pods)       */
/* -------------------------------------------------------------------------- */
function PredictionPod({ position, label, sublabel, color, selected, disabled, onSelect, reducedMotion }) {
  const meshRef = useRef()
  const [hovered, setHovered] = useState(false)

  useFrame((_, delta) => {
    if (!meshRef.current) return
    const targetScale = selected ? 1.18 : hovered && !disabled ? 1.09 : 1.0
    meshRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), delta * 7)
    if (!reducedMotion) {
      meshRef.current.rotation.y += delta * (selected ? 1.1 : 0.4)
    }
  })

  return (
    <Float speed={reducedMotion ? 0 : 2} rotationIntensity={0.15} floatIntensity={0.55}>
      <group
        position={position}
        onClick={(e) => {
          e.stopPropagation()
          if (!disabled) onSelect()
        }}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(true)
          document.body.style.cursor = disabled ? 'not-allowed' : 'pointer'
        }}
        onPointerOut={() => {
          setHovered(false)
          document.body.style.cursor = 'auto'
        }}
      >
        <mesh ref={meshRef} castShadow>
          <octahedronGeometry args={[1.45, 1]} />
          <meshStandardMaterial
            color={selected ? color : '#0f172a'}
            emissive={color}
            emissiveIntensity={selected ? 0.75 : hovered ? 0.45 : 0.2}
            roughness={0.25}
            metalness={0.65}
            wireframe={!selected && !hovered}
          />
        </mesh>
        {/* Outer halo ring */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.0, selected ? 0.08 : 0.04, 12, 48]} />
          <meshBasicMaterial color={color} transparent opacity={selected ? 0.95 : 0.45} />
        </mesh>

        <Html position={[0, -2.55, 0]} center zIndexRange={[1, 0]}>
          <button
            type="button"
            disabled={disabled}
            onClick={onSelect}
            className={`whitespace-nowrap rounded-xl border px-3.5 py-1.5 text-center backdrop-blur-md transition ${
              selected
                ? 'border-emerald-400 bg-emerald-500/25 text-white shadow-lg shadow-emerald-500/30'
                : 'border-slate-700 bg-slate-900/85 text-slate-200 hover:border-emerald-400/60'
            } disabled:opacity-50`}
          >
            <div className="font-display text-sm font-bold">{label}</div>
            <div className="text-[10px] text-slate-300">{sublabel}</div>
          </button>
        </Html>
      </group>
    </Float>
  )
}

export function PredictionArena3D({ selectedChoice, onSelect, disabled }) {
  const { config } = useGraphics()
  if (!config.use3D) {
    return <Default2DFallback title="3D Prediction Arena" subtitle="Select 0–5, 6–10, or 11+ runs below" />
  }

  return (
    <SceneShell camera={{ position: [0, 2.5, 11.5], fov: 44 }} className="h-[300px] sm:h-[340px] w-full rounded-3xl overflow-hidden border border-slate-800/90">
      <ambientLight intensity={0.5} />
      <directionalLight position={[6, 12, 8]} intensity={1.4} color="#f8fafc" />
      <pointLight position={[0, 4, 4]} intensity={1.5} color="#10b981" />
      <Sparkles count={config.particles} scale={16} size={2} speed={config.reducedMotion ? 0 : 0.35} color="#10b981" />

      <PredictionPod
        position={[-4.2, 0.5, 0]}
        label="0–5 Runs"
        sublabel="Tight / Wicket"
        color="#38bdf8"
        selected={selectedChoice === '0-5'}
        disabled={disabled}
        onSelect={() => onSelect('0-5')}
        reducedMotion={config.reducedMotion}
      />
      <PredictionPod
        position={[0, 0.9, 0.6]}
        label="6–10 Runs"
        sublabel="Balanced Over"
        color="#10b981"
        selected={selectedChoice === '6-10'}
        disabled={disabled}
        onSelect={() => onSelect('6-10')}
        reducedMotion={config.reducedMotion}
      />
      <PredictionPod
        position={[4.2, 0.5, 0]}
        label="11+ Runs"
        sublabel="Big Boundaries"
        color="#f59e0b"
        selected={selectedChoice === '11+'}
        disabled={disabled}
        onSelect={() => onSelect('11+')}
        reducedMotion={config.reducedMotion}
      />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3.2, 0]}>
        <circleGeometry args={[14, 48]} />
        <meshStandardMaterial color="#091a24" roughness={0.9} />
      </mesh>
      <OrbitControls enableZoom={false} maxPolarAngle={Math.PI / 2 - 0.1} minPolarAngle={0.4} />
    </SceneShell>
  )
}

/* -------------------------------------------------------------------------- */
/* 2. 3D CHAMPIONSHIP LEADERBOARD PODIUM (Gold, Silver, Bronze)               */
/* -------------------------------------------------------------------------- */
function PodiumColumn({ position, height, color, entry, medal, reducedMotion }) {
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.3, height, 2.3]} />
        <meshStandardMaterial color="#0f172a" metalness={0.65} roughness={0.28} />
      </mesh>
      <mesh position={[0, height + 0.06, 0]}>
        <boxGeometry args={[2.4, 0.12, 2.4]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.45} metalness={0.8} roughness={0.2} />
      </mesh>
      <Float speed={reducedMotion ? 0 : 1.8} floatIntensity={0.35}>
        <mesh position={[0, height + 0.85, 0]}>
          <octahedronGeometry args={[0.38, 0]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} metalness={0.8} roughness={0.2} />
        </mesh>
      </Float>
      {entry && (
        <Html position={[0, height + 1.85, 0]} center zIndexRange={[1, 0]}>
          <div className="whitespace-nowrap rounded-xl border border-slate-700/90 bg-[#070e1d]/95 px-3 py-1.5 text-center shadow-xl">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color }}>
              {medal} · #{entry.rank}
            </div>
            <div className="font-display text-sm font-bold text-white">{entry.username}</div>
            <div className="font-mono text-xs font-bold text-emerald-400">{entry.points} pts</div>
          </div>
        </Html>
      )}
    </group>
  )
}

export function LeaderboardPodium3D({ topThree = [] }) {
  const { config } = useGraphics()
  if (!config.use3D || topThree.length === 0) return null

  const first = topThree.find((r) => r.rank === 1) || topThree[0]
  const second = topThree.find((r) => r.rank === 2) || topThree[1]
  const third = topThree.find((r) => r.rank === 3) || topThree[2]

  return (
    <SceneShell camera={{ position: [0, 4.4, 11.5], fov: 42 }} className="h-[310px] w-full rounded-3xl overflow-hidden border border-slate-800/90">
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 12, 8]} intensity={1.5} color="#f8fafc" />
      <pointLight position={[0, 6, 3]} intensity={1.5} color="#fbbf24" />
      <Sparkles count={config.particles} scale={14} size={2.2} speed={config.reducedMotion ? 0 : 0.4} color="#fbbf24" />

      <PodiumColumn position={[-3.1, -1.6, 0]} height={2.3} color="#cbd5e1" entry={second} medal="SILVER" reducedMotion={config.reducedMotion} />
      <PodiumColumn position={[0, -1.6, 0.35]} height={3.3} color="#fbbf24" entry={first} medal="GOLD" reducedMotion={config.reducedMotion} />
      <PodiumColumn position={[3.1, -1.6, 0]} height={1.7} color="#fb923c" entry={third} medal="BRONZE" reducedMotion={config.reducedMotion} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.6, 0]}>
        <circleGeometry args={[12, 48]} />
        <meshStandardMaterial color="#091322" roughness={0.85} />
      </mesh>
      <OrbitControls enableZoom={false} maxPolarAngle={Math.PI / 2 - 0.08} minPolarAngle={0.35} />
    </SceneShell>
  )
}

/* -------------------------------------------------------------------------- */
/* 3. 3D HOLOGRAPHIC GEMINI AI ORB                                            */
/* -------------------------------------------------------------------------- */
function HologramOrb({ thinking, reducedMotion }) {
  const coreRef = useRef()
  const ring1Ref = useRef()
  const ring2Ref = useRef()

  useFrame((_, delta) => {
    if (reducedMotion) return
    const mult = thinking ? 3.2 : 1.0
    if (coreRef.current) {
      coreRef.current.rotation.y += delta * 0.7 * mult
      coreRef.current.rotation.x += delta * 0.3 * mult
    }
    if (ring1Ref.current) ring1Ref.current.rotation.z += delta * 0.9 * mult
    if (ring2Ref.current) ring2Ref.current.rotation.x -= delta * 0.8 * mult
  })

  const color = thinking ? '#38bdf8' : '#10b981'
  return (
    <Float speed={reducedMotion ? 0 : 2.2} floatIntensity={0.4}>
      <group>
        <mesh ref={coreRef}>
          <icosahedronGeometry args={[1.25, 2]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} wireframe />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.78, 24, 24]} />
          <meshStandardMaterial color="#ecfdf5" emissive={color} emissiveIntensity={0.9} roughness={0.2} />
        </mesh>
        <mesh ref={ring1Ref} rotation={[Math.PI / 3, 0.2, 0]}>
          <torusGeometry args={[1.85, 0.045, 12, 64]} />
          <meshBasicMaterial color={color} transparent opacity={0.75} />
        </mesh>
        <mesh ref={ring2Ref} rotation={[-Math.PI / 3, 0.4, 0]}>
          <torusGeometry args={[2.15, 0.035, 12, 64]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.55} />
        </mesh>
      </group>
    </Float>
  )
}

export function AskOrb3D({ thinking = false }) {
  const { config } = useGraphics()
  if (!config.use3D) {
    return <Default2DFallback title="Gemini AI Analyst" subtitle={thinking ? 'Analyzing match stats...' : 'Ready for questions'} />
  }
  return (
    <SceneShell camera={{ position: [0, 0.4, 6.2], fov: 44 }} className="h-44 sm:h-52 w-full rounded-3xl overflow-hidden border border-slate-800/90">
      <ambientLight intensity={0.45} />
      <pointLight position={[3, 4, 4]} intensity={2} color={thinking ? '#38bdf8' : '#10b981'} />
      <Sparkles count={config.particles} scale={8} size={2.2} speed={config.reducedMotion ? 0 : thinking ? 1.4 : 0.45} color={thinking ? '#38bdf8' : '#10b981'} />
      <HologramOrb thinking={thinking} reducedMotion={config.reducedMotion} />
      <OrbitControls enableZoom={false} enablePan={false} />
    </SceneShell>
  )
}

/* -------------------------------------------------------------------------- */
/* 4. 3D ROTATABLE OVER-BY-OVER CRICKET ANALYTICS BARS                        */
/* -------------------------------------------------------------------------- */
export function AnalyticsBars3D({ overs = [] }) {
  const { config } = useGraphics()
  const maxRuns = useMemo(() => Math.max(12, ...overs.map((o) => o.runs || 0)), [overs])

  if (!config.use3D) {
    return <Default2DFallback title="3D Over Analytics" subtitle="Switch quality to Low/Med/High/Ultra for 3D rotatable bars" />
  }

  return (
    <SceneShell camera={{ position: [0, 7.5, 17], fov: 44 }} className="h-[340px] w-full rounded-3xl overflow-hidden border border-slate-800/90">
      <ambientLight intensity={0.55} />
      <directionalLight position={[8, 16, 10]} intensity={1.4} color="#f8fafc" />
      <pointLight position={[0, 8, 2]} intensity={1.2} color="#10b981" />

      <group position={[-(Math.max(overs.length - 1, 0) * 1.15) / 2, -2.5, 0]}>
        {overs.map((ov, idx) => {
          const h = Math.max(0.35, (ov.runs / maxRuns) * 6.2)
          const color = ov.wickets > 0 ? '#f43f5e' : ov.runs >= 11 ? '#f59e0b' : ov.runs >= 6 ? '#10b981' : '#38bdf8'
          return (
            <group key={ov.over} position={[idx * 1.15, 0, 0]}>
              <mesh position={[0, h / 2, 0]} castShadow>
                <boxGeometry args={[0.72, h, 0.72]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.28} roughness={0.3} metalness={0.35} />
              </mesh>
              <Html position={[0, h + 0.45, 0]} center zIndexRange={[1, 0]}>
                <span className="pointer-events-none font-mono text-xs font-bold text-white drop-shadow">
                  {ov.runs}
                </span>
              </Html>
              <Html position={[0, -0.45, 0.55]} center zIndexRange={[1, 0]}>
                <span className="pointer-events-none font-mono text-[10px] font-semibold text-slate-400">
                  {`O${ov.over}`}
                </span>
              </Html>
            </group>
          )
        })}
      </group>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.55, 0]}>
        <planeGeometry args={[32, 12]} />
        <meshStandardMaterial color="#091322" roughness={0.9} />
      </mesh>
      <OrbitControls enableDamping dampingFactor={0.08} maxPolarAngle={Math.PI / 2 - 0.08} minDistance={8} maxDistance={28} />
    </SceneShell>
  )
}
