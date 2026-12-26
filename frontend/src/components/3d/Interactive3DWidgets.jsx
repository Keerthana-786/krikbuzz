import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { SERIES } from '../../lib/teams'
import { EXHIBIT, EXHIBIT_YAW } from '../../world/cameras'
import { canvasTexture, drawText, labelTexture } from '../../world/textures'
import { useWorld, world } from '../../world/worldStore'
import { LeatherBall } from './CricketBall3D'

const GOLD = '#d9a941'
const damp = THREE.MathUtils.damp

function useLabel(make, deps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const texture = useMemo(make, deps)
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

function useCursor() {
  const gl = useThree((s) => s.gl)
  useEffect(() => () => void (gl.domElement.style.cursor = ''), [gl])
  return (c) => (gl.domElement.style.cursor = c)
}

/* ---------------------------- prediction arena ---------------------------- */

const PODS = [
  { value: '0-5', range: '0–5', note: 'QUIET OVER', balls: 1 },
  { value: '6-10', range: '6–10', note: 'STEADY OVER', balls: 2 },
  { value: '11+', range: '11+', note: 'BIG OVER', balls: 3 },
]

function Pod({ pod, x, selected, disabled, onSelect }) {
  const { config } = useGraphics()
  const [hover, setHover] = useState(false)
  const cursor = useCursor()
  const body = useRef()
  const balls = useRef()
  const label = useLabel(
    () =>
      labelTexture(
        [
          { text: pod.range, y: 0.4, size: 190, weight: 700, color: selected ? '#14110a' : '#f4f1e8' },
          { text: pod.note, y: 0.82, size: 46, color: selected ? '#3b2d0c' : '#d9a941', spacing: '4px' },
        ],
        { w: 512, h: 320, bg: selected ? GOLD : '#101a16' }
      ),
    [selected]
  )
  useFrame((_, dt) => {
    const y = selected ? 0.75 : hover && !disabled ? 0.3 : 0
    body.current.position.y = config.reducedMotion ? y : damp(body.current.position.y, y, 9, dt)
    if (!config.reducedMotion) balls.current.rotation.y += dt * (selected ? 1.6 : 0.5)
  })
  return (
    <group
      position-x={x}
      onClick={(e) => {
        e.stopPropagation()
        if (!disabled) onSelect(pod.value)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHover(true)
        cursor(disabled ? 'not-allowed' : 'pointer')
      }}
      onPointerOut={() => {
        setHover(false)
        cursor('')
      }}
    >
      <mesh position-y={0.12} receiveShadow castShadow>
        <cylinderGeometry args={[1.75, 1.85, 0.24, 48]} />
        <meshStandardMaterial color="#18211d" roughness={0.6} />
      </mesh>
      <group ref={body}>
        <mesh position-y={1.05} castShadow>
          <cylinderGeometry args={[1.35, 1.45, 1.6, 48]} />
          <meshStandardMaterial color={selected ? '#3a2f14' : '#1c2722'} roughness={0.5} metalness={0.2} />
        </mesh>
        <mesh position-y={1.86}>
          <cylinderGeometry args={[1.4, 1.4, 0.05, 48]} />
          <meshStandardMaterial color={GOLD} roughness={0.35} metalness={0.7} emissive={GOLD} emissiveIntensity={selected ? 0.5 : 0.06} />
        </mesh>
        <mesh position={[0, 1.02, 1.5]} rotation-x={-0.06}>
          <planeGeometry args={[2.25, 1.4]} />
          <meshBasicMaterial map={label} toneMapped={false} />
        </mesh>
        <group ref={balls} position-y={2.45}>
          {Array.from({ length: pod.balls }, (_, i) => {
            const a = (i / pod.balls) * Math.PI * 2
            const r = pod.balls === 1 ? 0 : 0.62
            return <LeatherBall key={i} detail={0} branded={false} scale={0.44} position={[Math.cos(a) * r, 0, Math.sin(a) * r]} rotation={[0.5, a, 0.4]} />
          })}
        </group>
      </group>
    </group>
  )
}

function PredictionArena() {
  const pods = useWorld((s) => s.pods)
  if (!pods) return null
  return PODS.map((p, i) => (
    <Pod key={p.value} pod={p} x={(i - 1) * 4} selected={pods.choice === p.value} disabled={pods.disabled} onSelect={pods.onSelect} />
  ))
}

/* --------------------------------- podium --------------------------------- */

const CUP = new THREE.LatheGeometry(
  [[0, 0], [0.34, 0], [0.34, 0.1], [0.14, 0.18], [0.09, 0.34], [0.12, 0.46], [0.36, 0.66], [0.46, 0.98], [0.47, 1.2], [0.43, 1.2], [0.4, 0.98], [0, 0.72]].map(([r, y]) => new THREE.Vector2(r, y)),
  32
)

function Trophy({ color, scale }) {
  const ref = useRef()
  const { config } = useGraphics()
  useFrame((_, dt) => {
    if (!config.reducedMotion) ref.current.rotation.y += dt * 0.5
  })
  return (
    <group ref={ref} scale={scale}>
      <mesh geometry={CUP} castShadow>
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.28} emissive={color} emissiveIntensity={0.12} side={THREE.DoubleSide} />
      </mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * 0.47, 0.9, 0]}>
          <torusGeometry args={[0.2, 0.035, 8, 20]} />
          <meshStandardMaterial color={color} metalness={0.55} roughness={0.3} />
        </mesh>
      ))}
    </group>
  )
}

function PodiumStep({ x, height, color, place, row }) {
  const label = useLabel(
    () =>
      labelTexture(
        [
          { text: String(place), y: 0.2, size: 150, weight: 700, color },
          { text: row ? row.username : 'Open', y: 0.55, size: 74, weight: 600, color: row ? '#f4f1e8' : '#7d867f' },
          { text: row ? `${row.points} pts` : 'No entry yet', y: 0.8, size: 54, color: row ? '#e2b553' : '#7d867f' },
        ],
        { w: 512, h: 420, bg: '#101a16' }
      ),
    [row?.username, row?.points, place]
  )
  return (
    <group position-x={x}>
      <mesh position-y={height / 2} castShadow receiveShadow>
        <boxGeometry args={[3, height, 2.6]} />
        <meshStandardMaterial color="#1b2621" roughness={0.55} />
      </mesh>
      <mesh position-y={height + 0.04}>
        <boxGeometry args={[3.06, 0.08, 2.66]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.35} emissive={color} emissiveIntensity={0.15} />
      </mesh>
      <mesh position={[0, height - 1.12, 1.32]}>
        <planeGeometry args={[2.6, 2.13]} />
        <meshBasicMaterial map={label} toneMapped={false} />
      </mesh>
      {row && (
        <group position-y={height + 0.08}>
          <Trophy color={color} scale={place === 1 ? 1.45 : 1.05} />
        </group>
      )}
    </group>
  )
}

function Podium() {
  const rows = useWorld((s) => s.podium)
  return (
    <>
      <PodiumStep x={-3.15} height={2.7} color="#c9cdc8" place={2} row={rows[1]} />
      <PodiumStep x={0} height={3.5} color="#e0ae3d" place={1} row={rows[0]} />
      <PodiumStep x={3.15} height={2.35} color="#b9793f" place={3} row={rows[2]} />
    </>
  )
}

/* -------------------------------- analytics -------------------------------- */

const BAR = new THREE.BoxGeometry(0.62, 1, 0.62).translate(0, 0.5, 0) // base at y = 0

function OverBar({ x, z, over, max, color, series, active }) {
  const { config } = useGraphics()
  const cursor = useCursor()
  const ref = useRef()
  const h = Math.max(0.08, (over.runs / max) * 6)
  useFrame((_, dt) => {
    ref.current.scale.y = config.reducedMotion ? h : damp(ref.current.scale.y, h, 6, dt)
  })
  const show = (on) => {
    world.set({ barFocus: on ? { series, over: over.over } : null })
    cursor(on ? 'pointer' : '')
  }
  return (
    <group position={[x, 0, z]}>
      <mesh
        ref={ref}
        geometry={BAR}
        scale-y={0.05}
        castShadow
        onPointerOver={(e) => (e.stopPropagation(), show(true))}
        onPointerOut={() => show(false)}
        onClick={(e) => (e.stopPropagation(), show(true))}
      >
        <meshStandardMaterial color={active ? '#fff3cf' : color} roughness={0.5} emissive={color} emissiveIntensity={active ? 0.5 : 0.1} />
      </mesh>
      {Array.from({ length: over.wickets }, (_, i) => (
        <mesh key={i} position-y={h + 0.32 + i * 0.5} castShadow>
          <sphereGeometry args={[0.22, 16, 12]} />
          <meshStandardMaterial color="#b3291f" roughness={0.4} emissive="#b3291f" emissiveIntensity={0.25} />
        </mesh>
      ))}
    </group>
  )
}

function OverBars() {
  const bars = useWorld((s) => s.bars)
  const focus = useWorld((s) => s.barFocus)
  const count = Math.max(1, ...(bars || []).map((b) => b.overs.length))
  const max = Math.max(12, ...(bars || []).flatMap((b) => b.overs.map((o) => o.runs)))
  const step = Math.min(1.05, 17 / count)
  const axis = useLabel(() => axisTexture(count), [count])
  useEffect(() => () => world.set({ barFocus: null }), [])
  if (!bars?.length) return null
  const x0 = (-(count - 1) * step) / 2
  return (
    <>
      <mesh position-y={0.06} receiveShadow>
        <boxGeometry args={[count * step + 1, 0.12, bars.length * 1.5 + 2]} />
        <meshStandardMaterial color="#18221d" roughness={0.8} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.13, bars.length * 0.75 + 0.45]}>
        <planeGeometry args={[count * step, 0.8]} />
        <meshBasicMaterial map={axis} toneMapped={false} />
      </mesh>
      {bars.map((b, s) =>
        b.overs.map((o, i) => (
          <OverBar
            key={`${s}-${o.over}`}
            x={x0 + i * step}
            z={(s - (bars.length - 1) / 2) * -1.5}
            over={o}
            max={max}
            color={SERIES[s % 2]}
            series={s}
            active={focus?.series === s && focus?.over === o.over}
          />
        ))
      )}
    </>
  )
}

function axisTexture(count) {
  return canvasTexture(2048, 96, (c, w, h) => {
    c.fillStyle = '#18221d'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < count; i++) drawText(c, String(i + 1), ((i + 0.5) * w) / count, h / 2 + 4, { size: 64, color: '#c9cdc2' })
  })
}

/* --------------------------------- AI orb --------------------------------- */

const ORB_VERT = `varying vec3 vN, vV, vP; void main(){ vP=position; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`
const ORB_FRAG = `uniform float uTime, uThink; varying vec3 vN, vV, vP;
void main(){
  float rim = pow(1.-abs(dot(vN,vV)), 1.7);
  float scan = .72+.28*sin(vP.y*62.-uTime*(3.+uThink*9.));
  float pulse = .5+.5*sin(uTime*(1.4+uThink*6.));
  vec3 c = mix(vec3(.62,.86,.70), vec3(1.,.76,.32), .35+.65*uThink*pulse);
  float seam = smoothstep(.03,.0,abs(abs(vP.y)-.07));
  float stitch = seam*step(.45,fract(atan(vP.z,vP.x)*16.));
  gl_FragColor = vec4(c*(1.2+uThink*.5), (rim*.85+.09)*scan + stitch*.8);
}`

function AiOrb() {
  const { config } = useGraphics()
  const thinking = useWorld((s) => s.thinking)
  const ball = useRef()
  const rings = useRef()
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uThink: { value: 0 } }), [])
  useFrame((_, dt) => {
    uniforms.uThink.value = damp(uniforms.uThink.value, thinking ? 1 : 0, 5, dt)
    if (config.reducedMotion) return
    uniforms.uTime.value += dt
    const speed = 0.35 + uniforms.uThink.value * 2.2
    ball.current.rotation.y += dt * speed
    ball.current.position.y = 2.9 + Math.sin(uniforms.uTime.value * 1.1) * 0.09
    rings.current.children.forEach((r, i) => (r.rotation.z += dt * speed * (i % 2 ? -0.7 : 0.9)))
  })
  return (
    <>
      <mesh position-y={0.16} castShadow receiveShadow>
        <cylinderGeometry args={[1.25, 1.5, 0.32, 48]} />
        <meshStandardMaterial color="#18211d" roughness={0.5} metalness={0.3} />
      </mesh>
      <mesh position-y={0.34} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.75, 1.05, 64]} />
        <meshBasicMaterial color="#e8c06a" />
      </mesh>
      <mesh position-y={1.5}>
        <cylinderGeometry args={[1.35, 0.8, 2.3, 48, 1, true]} />
        <meshBasicMaterial color="#d9c98a" transparent opacity={0.07} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <group ref={ball} position-y={2.9} rotation-z={0.35}>
        <mesh scale={1.25}>
          <sphereGeometry args={[1, 64, 48]} />
          <shaderMaterial uniforms={uniforms} vertexShader={ORB_VERT} fragmentShader={ORB_FRAG} transparent depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <group ref={rings} position-y={2.9}>
        {[[1.75, 1.3, 0.2], [1.95, 1.75, -0.35]].map(([r, tiltX, tiltY]) => (
          <mesh key={r} rotation={[tiltX, tiltY, 0]}>
            <torusGeometry args={[r, 0.012, 6, 90, Math.PI * 1.55]} />
            <meshBasicMaterial color="#e8c06a" transparent opacity={0.7} />
          </mesh>
        ))}
      </group>
    </>
  )
}

/* ------------------------------- fan lounge ------------------------------- */

// Seats in front of the lounge camera where the latest messages are held up as placards
const SEATS = [[84.5, 9.9, 12.5], [82.6, 9.1, 17.5], [80.6, 8.2, 11], [79.5, 7.6, 21.5], [78.4, 6.9, 15.5]]

function Placard({ seat, fan }) {
  const label = useLabel(
    () =>
      labelTexture(
        [
          { text: fan.text.length > 26 ? `${fan.text.slice(0, 25)}…` : fan.text, y: 0.4, size: 92, weight: 700, color: '#17201b' },
          { text: fan.username, y: 0.8, size: 46, color: '#6b4f14' },
        ],
        { w: 640, h: 256, bg: '#efe7d2' }
      ),
    [fan.id]
  )
  return (
    <group position={seat} rotation-y={Math.PI / 2 + 0.22}>
      <mesh>
        <planeGeometry args={[2.9, 1.16]} />
        <meshBasicMaterial map={label} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -1.1, -0.03]}>
        <cylinderGeometry args={[0.03, 0.03, 1.4, 6]} />
        <meshLambertMaterial color="#5b4a33" />
      </mesh>
    </group>
  )
}

function FanLounge() {
  const fans = useWorld((s) => s.fans)
  return fans.slice(-SEATS.length).map((f, i) => <Placard key={f.id} fan={f} seat={SEATS[i]} />)
}

/* ------------------------------ landing, gate ------------------------------ */

function HeroBall() {
  const { config } = useGraphics()
  const portrait = useThree((s) => s.size.width / s.size.height < 1)
  const ref = useRef()
  useFrame((_, dt) => {
    ref.current.visible = world.get().scroll < 0.16 // the tour flies past it
    if (config.reducedMotion) return
    ref.current.rotation.y += dt * 0.38
    ref.current.rotation.x += dt * 0.09
  })
  return (
    <group position={portrait ? [0, 12.6, -53] : [-5.1, 9.2, -52.5]} rotation={[0.15, 0, -0.42]}>
      <group ref={ref}>
        <LeatherBall detail={config.detail} scale={portrait ? 1.9 : 2.5} />
      </group>
    </group>
  )
}

function PlayersGate() {
  const sign = useLabel(
    () => labelTexture([{ text: 'STEP INSIDE THE GAME', y: 0.52, size: 120, weight: 700, color: '#e2b553', spacing: '10px' }], { w: 1400, h: 160, bg: '#0f1713' }),
    []
  )
  return (
    <group position={[0, 0, -57]}>
      {[1, -1].map((s) => (
        <mesh key={s} position={[s * 5.4, 2.6, -2]}>
          <boxGeometry args={[4.2, 5.2, 6]} />
          <meshStandardMaterial color="#2a3730" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 5, -2]}>
        <boxGeometry args={[15, 1.5, 6]} />
        <meshStandardMaterial color="#2a3730" roughness={0.9} />
      </mesh>
      <mesh position={[0, 5, -5.05]} rotation-y={Math.PI}>
        <planeGeometry args={[7.4, 0.85]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
    </group>
  )
}

const EXHIBITS = { predictions: PredictionArena, leaderboard: Podium, analytics: OverBars, ask: AiOrb }

/** Only the current page's exhibit is mounted, so the others cost nothing. */
export function Interactive3DWidgets() {
  const station = useWorld((s) => s.station)
  const Exhibit = EXHIBITS[station]
  return (
    <>
      {Exhibit && (
        <group position={[EXHIBIT.x, 0.02, EXHIBIT.z]} rotation-y={EXHIBIT_YAW}>
          <Exhibit />
        </group>
      )}
      {station === 'home' && <HeroBall />}
      {station === 'auth' && <PlayersGate />}
      {station === 'chat' && <FanLounge />}
      {station === 'lost' && <LeatherBall detail={1} scale={0.42} position={[-59, 0.42, -17.2]} rotation={[0.5, 2.2, 0.4]} />}
    </>
  )
}
