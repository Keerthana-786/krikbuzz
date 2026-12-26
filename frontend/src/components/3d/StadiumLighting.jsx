import { useMemo } from 'react'
import { Stars } from '@react-three/drei'
import * as THREE from 'three'
import { useGraphics } from '../../context/GraphicsContext'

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
        <meshBasicMaterial color="#fefce8" />
      </mesh>
      {/* Subtle warm-white stadium floodlight beam */}
      <mesh position={[0, 17, 13]} rotation={[0.72, 0, 0]}>
        <coneGeometry args={[12, 26, 16, 1, true]} />
        <meshBasicMaterial color="#fef9c3" transparent opacity={0.04} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  )
}

export function StadiumLighting() {
  const { config } = useGraphics()

  const towers = useMemo(() => {
    const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]
    return angles.slice(0, config.floodlights).map((a) => ({
      pos: [Math.cos(a) * 53, 0, Math.sin(a) * 53],
      rotY: -a - Math.PI / 2,
    }))
  }, [config.floodlights])

  return (
    <>
      <ambientLight intensity={0.44} color="#f8fafc" />
      <directionalLight
        position={[24, 38, 18]}
        intensity={1.38}
        castShadow={config.shadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        color="#fffbeb"
      />
      <pointLight position={[0, 26, 0]} intensity={1.15} color="#fef3c7" distance={95} />
      <Stars
        radius={120}
        depth={45}
        count={config.particles * 5}
        factor={3.0}
        fade
        speed={config.reducedMotion ? 0 : 0.25}
      />
      {towers.map((tw, idx) => (
        <FloodlightTower key={idx} position={tw.pos} rotationY={tw.rotY} />
      ))}
    </>
  )
}
