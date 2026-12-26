import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'

/**
 * Articulated procedural 3D cricket player rig (head, helmet/cap, torso, arms, bat, legs).
 * Procedural animations are triggered directly by WebSocket delivery events.
 */
function PlayerRig({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  jersey = '#10b981',
  pants = '#0f172a',
  hasBat = false,
  hasHelmet = false,
  isUmpire = false,
  role = 'fielder', // striker | non_striker | bowler | keeper | umpire | fielder
  animState = 'idle', // idle | bowl | bat_hit | bat_defend | run | celebrate_wicket | celebrate_boundary
  animProgress = 0,
}) {
  const groupRef = useRef()
  const rightArmRef = useRef()
  const leftArmRef = useRef()
  const torsoRef = useRef()

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime()
    if (!groupRef.current) return

    // Reset subtle idle pose
    let bob = Math.sin(t * 2.2 + position[0]) * 0.025
    let rArmX = 0.1
    let rArmZ = -0.15
    let lArmX = 0.1
    let torsoX = 0

    if (role === 'bowler' && animState === 'bowl' && animProgress < 0.45) {
      // Bowling run-up & arm wheel
      const u = animProgress / 0.45
      groupRef.current.position.z = position[2] - 2.5 + u * 2.5
      rArmX = -u * Math.PI * 2.2
      torsoX = 0.22
    } else if (role === 'striker' && (animState === 'bat_hit' || animState === 'bat_pull' || animState === 'bat_defend') && animProgress > 0.25 && animProgress < 0.75) {
      const u = Math.sin(((animProgress - 0.25) / 0.5) * Math.PI)
      if (animState === 'bat_pull') {
        rArmX = -1.1 * u
        rArmZ = -0.8 * u
        lArmX = -1.0 * u
        torsoX = -0.15 * u
      } else if (animState === 'bat_hit') {
        rArmX = -1.4 * u
        lArmX = -1.2 * u
        torsoX = 0.28 * u
      } else {
        rArmX = -0.65 * u
        lArmX = -0.6 * u
        torsoX = 0.22 * u
      }
    } else if ((role === 'striker' || role === 'non_striker') && animState === 'run' && animProgress > 0.45) {
      const u = Math.sin(((animProgress - 0.45) / 0.55) * Math.PI)
      const dir = role === 'striker' ? -1 : 1
      groupRef.current.position.z = position[2] + dir * u * 8.5
      bob = Math.abs(Math.sin(u * Math.PI * 4)) * 0.12
      rArmX = Math.sin(u * Math.PI * 4) * 0.6
      lArmX = -Math.sin(u * Math.PI * 4) * 0.6
    } else if (animState === 'celebrate_wicket' && animProgress > 0.45) {
      // Bowler, keeper & fielders raise arms
      if (role === 'bowler' || role === 'keeper' || role === 'fielder') {
        const u = Math.sin(animProgress * Math.PI * 4)
        rArmZ = -2.4 + u * 0.25
        lArmX = -2.2
        bob = Math.abs(u) * 0.18
      }
    } else if (animState === 'celebrate_boundary' && animProgress > 0.45 && role === 'striker') {
      rArmZ = -2.3
    } else {
      groupRef.current.position.z = position[2]
    }

    groupRef.current.position.y = position[1] + bob
    if (rightArmRef.current) {
      rightArmRef.current.rotation.x = rArmX
      rightArmRef.current.rotation.z = rArmZ
    }
    if (leftArmRef.current) {
      leftArmRef.current.rotation.x = lArmX
    }
    if (torsoRef.current) {
      torsoRef.current.rotation.x = torsoX
    }
  })

  const jacketColor = isUmpire ? '#f8fafc' : jersey
  const legColor = isUmpire ? '#1e293b' : pants

  return (
    <group ref={groupRef} position={position} rotation={rotation}>
      {/* Legs */}
      <mesh position={[-0.14, 0.42, 0]} castShadow>
        <capsuleGeometry args={[0.09, 0.56, 4, 8]} />
        <meshStandardMaterial color={legColor} roughness={0.7} />
      </mesh>
      <mesh position={[0.14, 0.42, 0]} castShadow>
        <capsuleGeometry args={[0.09, 0.56, 4, 8]} />
        <meshStandardMaterial color={legColor} roughness={0.7} />
      </mesh>

      {/* Torso + Arms + Head */}
      <group ref={torsoRef} position={[0, 1.05, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.46, 0.62, 0.26]} />
          <meshStandardMaterial color={jacketColor} roughness={0.55} />
        </mesh>

        {/* Head */}
        <mesh position={[0, 0.48, 0]} castShadow>
          <sphereGeometry args={[0.16, 12, 12]} />
          <meshStandardMaterial color="#d9a077" roughness={0.6} />
        </mesh>

        {/* Helmet or Cap */}
        {hasHelmet ? (
          <mesh position={[0, 0.52, -0.02]}>
            <sphereGeometry args={[0.18, 12, 12]} />
            <meshStandardMaterial color={jersey} roughness={0.35} metalness={0.25} />
          </mesh>
        ) : (
          <mesh position={[0, 0.61, 0.04]}>
            <cylinderGeometry args={[0.16, 0.16, 0.07, 12]} />
            <meshStandardMaterial color={isUmpire ? '#0f172a' : jersey} roughness={0.6} />
          </mesh>
        )}

        {/* Right Arm (+ Bat if batter) */}
        <group ref={rightArmRef} position={[0.31, 0.22, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <capsuleGeometry args={[0.07, 0.36, 4, 8]} />
            <meshStandardMaterial color={jacketColor} roughness={0.6} />
          </mesh>
          {hasBat && (
            <group position={[0, -0.52, 0.18]} rotation={[0.45, 0, 0]}>
              <mesh position={[0, 0.22, 0]}>
                <cylinderGeometry args={[0.025, 0.025, 0.32, 8]} />
                <meshStandardMaterial color="#0f172a" />
              </mesh>
              <mesh position={[0, -0.22, 0]} castShadow>
                <boxGeometry args={[0.14, 0.64, 0.05]} />
                <meshStandardMaterial color="#eab308" roughness={0.5} />
              </mesh>
            </group>
          )}
        </group>

        {/* Left Arm */}
        <group ref={leftArmRef} position={[-0.31, 0.22, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <capsuleGeometry args={[0.07, 0.36, 4, 8]} />
            <meshStandardMaterial color={jacketColor} roughness={0.6} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

const FIELDER_POSITIONS = [
  [-6, 0, 14],   // Slip
  [-11, 0, 10],  // Point
  [-16, 0, 2],   // Cover
  [-14, 0, -10], // Mid-off
  [14, 0, -10],  // Mid-on
  [17, 0, 2],    // Mid-wicket
  [12, 0, 13],   // Square leg
  [-24, 0, -16], // Deep extra cover
  [25, 0, -15],  // Long-on
]

export function CricketPlayers({
  battingColor = '#eab308',
  bowlingColor = '#38bdf8',
  latestBall,
  ballTriggerKey,
  reducedMotion,
}) {
  const progressRef = useRef(1)
  const animStateRef = useRef('idle')

  useEffect(() => {
    if (ballTriggerKey > 0 && latestBall) {
      progressRef.current = 0
      if (latestBall.wicket) animStateRef.current = 'celebrate_wicket'
      else if (latestBall.bat_runs === 6) animStateRef.current = 'bat_pull'
      else if (latestBall.bat_runs === 4) animStateRef.current = 'celebrate_boundary'
      else if (latestBall.bat_runs >= 1) animStateRef.current = 'run'
      else animStateRef.current = 'bat_defend'
    }
  }, [ballTriggerKey, latestBall])

  useFrame((_, delta) => {
    if (progressRef.current < 1) {
      const speed = reducedMotion ? 1.5 : 0.62
      progressRef.current = Math.min(1, progressRef.current + delta * speed)
    } else {
      animStateRef.current = 'idle'
    }
  })

  const fielders = useMemo(() => FIELDER_POSITIONS, [])

  return (
    <group>
      {/* Striker (at batting end z = +9.4) */}
      <PlayerRig
        position={[-0.45, 0, 9.4]}
        rotation={[0, Math.PI, 0]}
        jersey={battingColor}
        hasBat
        hasHelmet
        role="striker"
        animState={animStateRef.current === 'idle' ? 'idle' : animStateRef.current === 'bat_defend' ? 'bat_defend' : animStateRef.current === 'bat_pull' ? 'bat_pull' : animStateRef.current === 'celebrate_boundary' ? 'celebrate_boundary' : animStateRef.current === 'run' ? 'run' : 'bat_hit'}
        animProgress={progressRef.current}
      />

      {/* Non-striker (at bowling end z = -9.2) */}
      <PlayerRig
        position={[-1.1, 0, -9.2]}
        rotation={[0, 0, 0]}
        jersey={battingColor}
        hasBat
        hasHelmet
        role="non_striker"
        animState={animStateRef.current}
        animProgress={progressRef.current}
      />

      {/* Bowler (at z = -10.5) */}
      <PlayerRig
        position={[0.6, 0, -10.5]}
        rotation={[0, 0, 0]}
        jersey={bowlingColor}
        role="bowler"
        animState={progressRef.current < 0.45 ? 'bowl' : animStateRef.current}
        animProgress={progressRef.current}
      />

      {/* Wicketkeeper (behind stumps at z = +13.2) */}
      <PlayerRig
        position={[0.2, 0, 13.2]}
        rotation={[0, Math.PI, 0]}
        jersey={bowlingColor}
        hasHelmet
        role="keeper"
        animState={animStateRef.current}
        animProgress={progressRef.current}
      />

      {/* Main Umpire (at bowling end z = -12.8) */}
      <PlayerRig position={[0, 0, -12.8]} rotation={[0, 0, 0]} isUmpire role="umpire" />
      {/* Square Leg Umpire */}
      <PlayerRig position={[14, 0, 9.5]} rotation={[0, -Math.PI / 2, 0]} isUmpire role="umpire" />

      {/* 9 Outfield / Infield Fielders (+ Bowler + Keeper = 11) */}
      {fielders.map((pos, idx) => (
        <PlayerRig
          key={idx}
          position={pos}
          rotation={[0, Math.atan2(-pos[0], 9 - pos[2]), 0]}
          jersey={bowlingColor}
          role="fielder"
          animState={animStateRef.current}
          animProgress={progressRef.current}
        />
      ))}
    </group>
  )
}
