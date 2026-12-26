import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useGraphics } from '../../context/GraphicsContext'
import { BOUNDARY, CREASE_Z, CONTACT, STUMPS_Z, onMoment, playback } from '../../world/matchPlay'
import { paintScreen, pitchTexture, ribbonTexture, seatTexture } from '../../world/textures'
import { useWorld } from '../../world/worldStore'

const OVAL = BOUNDARY.z / BOUNDARY.x // squash applied to every ring so it follows the boundary

/* ---------------------------------- turf ---------------------------------- */

const TURF_NOISE = `
varying vec3 vWorld;
float th(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float tn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(th(i),th(i+vec2(1,0)),f.x), mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x), f.y); }
float band(float v, float w){ float s = sin(v*3.14159265/w); float a = fwidth(v)*3.14159/w; return smoothstep(-a-.06, a+.06, s); }
`
const TURF_COLOR = `
{
  vec2 p = vWorld.xz;
  float e = length(p / vec2(${BOUNDARY.x.toFixed(1)}, ${BOUNDARY.z.toFixed(1)}));
  float lengthwise = band(p.x, 5.2), across = band(p.y, 5.2);
  float mow = lengthwise*.62 + across*.38;
  vec3 dark = vec3(.050,.142,.040), light = vec3(.098,.232,.062);
  vec3 g = mix(dark, light, mow);
  g *= .84 + .30*tn(p*.09) + .10*tn(p*.9);
  float near = clamp(1. - length(cameraPosition - vWorld)/55., 0., 1.);
  g *= 1. + near*(tn(p*vec2(38.,24.))-.5)*.75;
  // The square: strips at different stages of preparation either side of the match pitch
  float sq = smoothstep(16.6,16.2,abs(p.x))*smoothstep(12.4,12.0,abs(p.y));
  float strip = th(vec2(floor((p.x+1.6)/3.2),3.));
  g = mix(g, mix(vec3(.125,.20,.062), vec3(.24,.225,.105), strip*.75), sq*.8);
  // Bowlers' run-ups and worn ends
  float wear = smoothstep(2.2,.2,abs(p.x))*smoothstep(26.,11.,abs(p.y))*step(11.,abs(p.y));
  g = mix(g, vec3(.21,.19,.095), wear*(.25+.35*tn(p*1.4)));
  g = mix(g, g*.72, smoothstep(1.0,1.06,e));
  diffuseColor.rgb = g;
}
`

function Turf() {
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 })
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position,1.)).xyz;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${TURF_NOISE}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${TURF_COLOR}`)
    }
    return m
  }, [])
  return (
    <mesh rotation-x={-Math.PI / 2} scale={[80, 80 * OVAL, 1]} receiveShadow material={material}>
      <circleGeometry args={[1, 96]} />
    </mesh>
  )
}

function ringMesh(points, y, size) {
  // Small flat discs along a path, merged into one draw call
  return mergeGeometries(points.map(([x, z]) => new THREE.CircleGeometry(size, 10).rotateX(-Math.PI / 2).translate(x, y, z)))
}

function Markings() {
  const { rope, circle, lines, map } = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      Array.from({ length: 90 }, (_, i) => {
        const a = (i / 90) * Math.PI * 2
        return new THREE.Vector3(Math.cos(a) * BOUNDARY.x, 0.09, Math.sin(a) * BOUNDARY.z)
      }),
      true
    )
    // 30-yard circle: two 27.4 m semicircles joined by straights
    const dots = []
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2
      dots.push([Math.cos(a) * 27.4, Math.sin(a) * 27.4 + Math.sign(Math.sin(a) || 1) * STUMPS_Z])
    }
    ;[-6, 0, 6].forEach((z) => dots.push([27.4, z], [-27.4, z]))
    const line = (w, d, x, z) => new THREE.BoxGeometry(w, 0.012, d).translate(x, 0.036, z)
    const lines = mergeGeometries(
      [1, -1].flatMap((s) => [
        line(2.64, 0.05, 0, s * STUMPS_Z),
        line(3.66, 0.05, 0, s * CREASE_Z),
        line(0.05, 2.44, 1.32, s * (STUMPS_Z - 0.1)),
        line(0.05, 2.44, -1.32, s * (STUMPS_Z - 0.1)),
        line(0.04, 1.2, 0.89, s * (STUMPS_Z - 0.6)),
        line(0.04, 1.2, -0.89, s * (STUMPS_Z - 0.6)),
      ])
    )
    return { rope: new THREE.TubeGeometry(curve, 240, 0.16, 6, true), circle: ringMesh(dots, 0.03, 0.22), lines, map: pitchTexture() }
  }, [])
  return (
    <>
      <mesh position-y={0.015} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[3.05, 22.6]} />
        <meshStandardMaterial map={map} roughness={0.95} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh geometry={lines}>
        <meshStandardMaterial color="#f7f4ea" roughness={0.9} />
      </mesh>
      <mesh geometry={circle}>
        <meshLambertMaterial color="#efece0" />
      </mesh>
      <mesh geometry={rope}>
        <meshStandardMaterial color="#f2eee0" roughness={0.7} />
      </mesh>
    </>
  )
}

/* ---------------------------------- wicket --------------------------------- */

const STUMP_GEO = new THREE.CylinderGeometry(0.019, 0.019, 0.71, 8).translate(0, 0.355, 0)
const BAIL_GEO = new THREE.CylinderGeometry(0.012, 0.012, 0.11, 6).rotateZ(Math.PI / 2)
const WOOD = new THREE.MeshStandardMaterial({ color: '#e8c98f', roughness: 0.55, emissive: '#3a2508', emissiveIntensity: 0.25 })

function Wicket({ z, striker = false }) {
  const stumps = useRef([])
  const bails = useRef([])
  useFrame(() => {
    if (!striker) return
    const { play, t } = playback
    const u = play?.dismissal === 'bowled' ? Math.max(0, t - CONTACT - 0.09) : 0
    const k = Math.min(1, u * 6)
    stumps.current.forEach((s, i) => {
      s.rotation.x = [0.35, 1.15, 0.2][i] * k
      s.rotation.z = [0.3, 0.05, -0.42][i] * k
    })
    bails.current.forEach((b, i) => {
      const side = i ? 1 : -1
      b.position.set(side * (0.057 + u * 1.3), Math.max(0.02, 0.722 + u * 3.6 - u * u * 6.5), u * (i ? 2.1 : 1.6))
      b.rotation.set(u * 13, u * 9 * side, 0)
    })
  })
  return (
    <group position={[0, 0.02, z]}>
      {[-0.114, 0, 0.114].map((x, i) => (
        <mesh key={x} ref={(m) => (stumps.current[i] = m)} position-x={x} geometry={STUMP_GEO} material={WOOD} castShadow />
      ))}
      {[-1, 1].map((s, i) => (
        <mesh key={s} ref={(m) => (bails.current[i] = m)} position={[s * 0.057, 0.722, 0]} geometry={BAIL_GEO} material={WOOD} />
      ))}
    </group>
  )
}

/* ---------------------------------- stands --------------------------------- */

// Rake of each seating tier as [inner radius, y, outer radius, y]
const TIERS = [
  [79, 1.6, 98, 10.5],
  [97, 15.5, 116, 27],
  [114, 32, 133, 46],
]

function Stands() {
  const parts = useMemo(() => {
    const lathe = (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 128).scale(1, 1, OVAL)
    const walls = mergeGeometries([
      lathe([[79, 0], [79, 1.6]]),
      lathe([[98, 10.5], [98, 11.4], [100, 11.4]]),
      lathe([[97, 14.2], [97, 16.4]]),
      lathe([[116, 27], [116, 28], [118, 28]]),
      lathe([[114, 30.6], [114, 32.9]]),
      lathe([[133, 46], [133, 58], [150, 60]]),
    ])
    const suites = mergeGeometries([lathe([[100, 11.4], [100, 14.2]]), lathe([[118, 28], [118, 30.6]])])
    const roof = lathe([[104, 55], [118, 58.5], [146, 61], [146, 60], [118, 57.2], [104, 54.2], [104, 55]])
    const trusses = mergeGeometries(
      Array.from({ length: 40 }, (_, i) => {
        const a = (i / 40) * Math.PI * 2
        return new THREE.BoxGeometry(42, 0.9, 0.35).rotateZ(0.1).translate(125, 56.6, 0).rotateY(a).scale(1, 1, OVAL)
      })
    )
    return { seats: mergeGeometries(TIERS.map(([a, b, c, d]) => lathe([[a, b], [c, d]]))), walls, suites, roof, trusses, map: seatTexture() }
  }, [])
  return (
    <>
      <mesh geometry={parts.seats}>
        <meshLambertMaterial map={parts.map} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={parts.walls}>
        <meshLambertMaterial color="#1a2421" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={parts.suites}>
        <meshBasicMaterial color="#6e5530" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={parts.roof}>
        <meshLambertMaterial color="#39423e" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={parts.trusses}>
        <meshLambertMaterial color="#59625c" />
      </mesh>
    </>
  )
}

/* ---------------------------------- crowd ---------------------------------- */

const SHIRTS = ['#d9a941', '#e8e2d0', '#8f9a93', '#2f6b4c', '#a4472f', '#3b5570', '#c7b48c', '#54433a', '#6f8f5f'].map((c) => new THREE.Color(c))

/** Spectators are one instanced draw call and animate in the vertex shader, so they cost no CPU. */
function Crowd({ count, still }) {
  const uniforms = useRef({ uTime: { value: 0 }, uExcite: { value: 0 } })
  const mesh = useMemo(() => {
    const body = new THREE.CylinderGeometry(0.2, 0.24, 0.72, 6).translate(0, 0.42, 0)
    const head = new THREE.IcosahedronGeometry(0.15, 1).translate(0, 0.95, 0)
    const tint = (g, r, gg, b) => {
      const n = g.attributes.position.count
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [r, gg, b][i % 3]), 3))
      return g.index ? g.toNonIndexed() : g
    }
    const geometry = mergeGeometries([tint(body, 1, 1, 1), tint(head, 0.62, 0.44, 0.32)])
    const material = new THREE.MeshLambertMaterial({ vertexColors: true })
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms.current)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uExcite;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 seat = instanceMatrix[3].xyz;
        float ph = fract(sin(dot(seat.xz, vec2(12.98,78.23)))*43758.5);
        float jump = abs(sin(uTime*(5.+ph*3.)+ph*6.28)) * uExcite * step(.18, ph);
        transformed.y += jump*.55 + sin(uTime*(.8+ph)+ph*20.)*.02;
        transformed.x += sin(uTime*.7+ph*30.)*.04*position.y;`
      )
    }
    const m = new THREE.InstancedMesh(geometry, material, count)
    const o = new THREE.Object3D()
    let seated = 0
    for (let i = 0; i < count; i++) {
      // Weight towards the lower tier, which is closest to every camera
      const roll = Math.random()
      const [r0, y0, r1, y1] = TIERS[roll < 0.55 ? 0 : roll < 0.85 ? 1 : 2]
      const row = Math.floor(Math.random() * 20) / 20
      const r = r0 + 0.6 + row * (r1 - r0 - 1.2)
      const a = Math.random() * Math.PI * 2
      if (Math.abs(((a * 24) / Math.PI) % 2 - 1) < 0.07) continue // aisles
      o.position.set(Math.cos(a) * r, y0 + ((r - r0) / (r1 - r0)) * (y1 - y0), Math.sin(a) * r * OVAL)
      o.rotation.y = Math.atan2(-o.position.x, -o.position.z)
      o.scale.setScalar(0.92 + Math.random() * 0.22)
      o.updateMatrix()
      m.setMatrixAt(seated, o.matrix)
      m.setColorAt(seated, SHIRTS[(Math.random() * SHIRTS.length) | 0])
      seated++
    }
    m.count = seated // instances left over from skipped aisle seats would stand at the origin
    m.frustumCulled = false
    return m
  }, [count])
  useEffect(() => () => {
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.dispose()
  }, [mesh])
  useFrame((_, dt) => {
    if (still) return
    uniforms.current.uTime.value += dt
    uniforms.current.uExcite.value = THREE.MathUtils.damp(uniforms.current.uExcite.value, playback.excitement, 6, dt)
  })
  return <primitive object={mesh} dispose={null} />
}

/* ---------------------------- LED boards and screens ---------------------------- */

function LedBoards({ still }) {
  const { boards, ribbon, map } = useMemo(() => {
    const band = (r, y0, y1) =>
      new THREE.LatheGeometry([new THREE.Vector2(r, y0), new THREE.Vector2(r - (y1 - y0) * 0.12, y1)], 128).scale(1, 1, OVAL)
    const map = ribbonTexture()
    map.repeat.x *= -1 // u runs right to left when the ring is seen from inside
    return { boards: band(74.5, 0.1, 1.15), ribbon: band(96.9, 14.5, 16.2), map }
  }, [])
  useFrame((_, dt) => {
    if (!still) map.offset.x += dt * 0.006
  })
  return [boards, ribbon].map((g, i) => (
    <mesh key={i} geometry={g}>
      <meshBasicMaterial map={map} side={THREE.BackSide} color="#d8d8d8" />
      <mesh geometry={g}>
        <meshLambertMaterial color="#141b18" />
      </mesh>
    </mesh>
  ))
}

function BigScreens() {
  const match = useWorld((s) => s.match)
  const cinema = useWorld((s) => s.station === 'cinema')
  const { texture, ctx } = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 576
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return { texture: t, ctx: canvas.getContext('2d') }
  }, [])

  useEffect(() => {
    let timer
    const paint = (moment) => {
      paintScreen(ctx, 1024, 576, { match, station: cinema ? 'cinema' : '', moment })
      texture.needsUpdate = true
    }
    paint()
    document.fonts?.load('700 100px "Barlow Condensed"').then(() => paint())
    const off = onMoment((play) => {
      if (!['FOUR', 'SIX', 'WICKET'].includes(play.kind) || cinema) return
      paint(play.kind)
      clearTimeout(timer)
      timer = setTimeout(() => paint(), 1400)
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [match, cinema, ctx, texture])

  return [1, -1].map((s) => (
    <group key={s} position={[0, 45, s * 116]} rotation={[s * -0.12, s > 0 ? Math.PI : 0, 0, 'YXZ']}>
      <mesh position-z={-0.6}>
        <boxGeometry args={[42, 24.4, 1]} />
        <meshLambertMaterial color="#141b18" />
      </mesh>
      <mesh>
        <planeGeometry args={[40, 22.5]} />
        <meshBasicMaterial map={texture} toneMapped={false} fog={false} />
      </mesh>
    </group>
  ))
}

export function StadiumScene() {
  const { config } = useGraphics()
  return (
    <>
      <Turf />
      <Markings />
      <Wicket z={STUMPS_Z} striker />
      <Wicket z={-STUMPS_Z} />
      <LedBoards still={config.reducedMotion} />
      <Stands />
      <Crowd key={config.crowd} count={config.crowd} still={config.reducedMotion} />
      <BigScreens />
      {/* Sight screens behind each bowler's arm */}
      {[1, -1].map((s) => (
        <mesh key={s} position={[0, 3.2, s * 71.4]}>
          <boxGeometry args={[11, 5.6, 0.3]} />
          <meshLambertMaterial color="#d8d6cc" />
        </mesh>
      ))}
    </>
  )
}
