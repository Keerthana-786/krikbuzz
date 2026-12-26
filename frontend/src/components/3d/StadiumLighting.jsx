import { useMemo } from 'react'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'
import { canvasTexture } from '../../world/textures'

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`
const SKY_FRAG = `
varying vec3 vDir;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3,289.1)))*43758.5453); }
void main(){
  float y = max(vDir.y, 0.);
  vec3 zenith = vec3(.0025,.006,.013), mid = vec3(.008,.022,.036), glow = vec3(.30,.155,.06);
  vec3 c = mix(mid, zenith, smoothstep(.12,.75,y));
  float west = .5 + .5*dot(normalize(vDir.xz + 1e-4), normalize(vec2(-.5,.85)));
  c = mix(c, glow, exp(-y*6.5) * (.25 + .75*west*west));
  vec2 g = vec2(atan(vDir.z, vDir.x)*90., vDir.y*110.);
  float s = h(floor(g));
  c += step(.9965, s) * smoothstep(.35,.0,length(fract(g)-.5)) * smoothstep(.3,.6,y) * .5;
  gl_FragColor = vec4(c,1.);
  #include <colorspace_fragment>
}`

const TOWERS = [40, 140, 220, 320].map((deg) => {
  const a = (deg * Math.PI) / 180
  return { x: Math.cos(a) * 146, z: Math.sin(a) * 140, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) }
})
const LAMPS = Array.from({ length: 40 }, (_, i) => [((i % 8) - 3.5) * 2.1, (Math.floor(i / 8) - 2) * 2.1])

function Towers() {
  const { lamps, glow } = useMemo(() => {
    const geometry = new THREE.CircleGeometry(0.82, 10)
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicMaterial({ color: '#fff6df', toneMapped: false, fog: false }), TOWERS.length * LAMPS.length)
    const tower = new THREE.Object3D()
    const lamp = new THREE.Object3D()
    tower.add(lamp)
    TOWERS.forEach((t, i) => {
      tower.position.set(t.x, 78, t.z)
      tower.rotation.set(0.42, t.yaw, 0, 'YXZ')
      LAMPS.forEach(([x, y], j) => {
        lamp.position.set(x, y, 0.75)
        tower.updateMatrixWorld()
        mesh.setMatrixAt(i * LAMPS.length + j, lamp.matrixWorld)
      })
    })
    mesh.computeBoundingSphere()
    const glow = canvasTexture(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, 'rgba(255,240,205,.85)')
      g.addColorStop(0.25, 'rgba(255,226,170,.28)')
      g.addColorStop(1, 'rgba(255,220,160,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    })
    return { lamps: mesh, glow }
  }, [])
  return (
    <>
      <primitive object={lamps} />
      {TOWERS.map((t) => (
        <group key={t.x + t.z} position={[t.x, 0, t.z]}>
          <mesh position={[0, 38, 0]}>
            <cylinderGeometry args={[0.8, 1.7, 76, 8]} />
            <meshLambertMaterial color="#2b3432" />
          </mesh>
          <mesh position={[0, 78, 0]} rotation={[0.42, t.yaw, 0, 'YXZ']}>
            <boxGeometry args={[18, 12, 1.2]} />
            <meshLambertMaterial color="#1a211f" />
          </mesh>
          <sprite position={[0, 77, 0]} scale={[62, 62, 1]}>
            <spriteMaterial map={glow} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} opacity={0.75} />
          </sprite>
        </group>
      ))}
    </>
  )
}

export function StadiumLighting() {
  const { config } = useGraphics()
  return (
    <>
      <mesh scale={600} frustumCulled={false}>
        <sphereGeometry args={[1, 32, 20]} />
        <shaderMaterial vertexShader={SKY_VERT} fragmentShader={SKY_FRAG} side={THREE.BackSide} depthWrite={false} />
      </mesh>
      <hemisphereLight args={['#c9d6d2', '#26402c', 0.85]} />
      {/* Key tower. One shadow map, framed on the square where players cast visible shadows. */}
      <directionalLight
        key={config.shadowMap}
        position={[70, 82, 58]}
        intensity={2.1}
        color="#fff1d6"
        castShadow={config.shadowMap > 0}
        shadow-mapSize={[config.shadowMap || 1, config.shadowMap || 1]}
        shadow-camera-left={-48}
        shadow-camera-right={48}
        shadow-camera-top={48}
        shadow-camera-bottom={-48}
        shadow-camera-near={20}
        shadow-camera-far={220}
        shadow-bias={-0.0006}
        shadow-normalBias={0.03}
      />
      {TOWERS.slice(1, 1 + config.fillLights).map((t) => (
        <directionalLight key={t.x + t.z} position={[t.x, 78, t.z]} intensity={0.75} color="#e9f1ff" />
      ))}
      <Towers />
    </>
  )
}
