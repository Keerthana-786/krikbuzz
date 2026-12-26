import { useEffect, useRef } from 'react'
import { useGraphics } from '../context/GraphicsContext'
import { BOUNDARY, FIELDERS, KEEPER, STUMPS_Z, advancePlayback, ballAt, playback } from '../world/matchPlay'
import { kitFor } from '../lib/teams'
import { useWorld } from '../world/worldStore'

/**
 * Overhead view for devices without WebGL, or people who prefer it. It plays the same
 * choreography as the 3D stadium, so live deliveries still move.
 */
export function Ground2D() {
  const { config } = useGraphics()
  const live = useWorld((s) => s.station === 'live')
  const match = useWorld((s) => s.match)
  const ball = useRef(null)

  useEffect(() => {
    let raf
    let last = performance.now()
    const p = { x: 0, y: 0, z: 0 }
    const tick = (now) => {
      advancePlayback(Math.min(0.1, (now - last) / 1000), config.reducedMotion)
      last = now
      const on = playback.play && ballAt(playback.play, playback.t, p)
      const el = ball.current
      el.style.opacity = on ? 1 : 0
      if (on) {
        el.setAttribute('cx', p.x)
        el.setAttribute('cy', -p.z)
        el.setAttribute('r', 1.1 + p.y * 0.07) // grows with height
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [config.reducedMotion])

  const bat = kitFor(match?.batting_team_short).shirt
  const bowl = kitFor(match?.bowling_team_short).shirt
  const dot = (x, z, fill, key) => <circle key={key} cx={x} cy={-z} r="1.5" fill={fill} stroke="#f4f1e8" strokeWidth=".35" />
  return (
    <div className="fixed inset-0 bg-[radial-gradient(ellipse_at_50%_40%,#1d2a24,#0a0f0d_70%)]" aria-hidden>
      <svg viewBox="-84 -80 168 160" preserveAspectRatio="xMidYMid meet" className={live ? 'h-full w-full pt-28 pb-72 lg:pt-20 lg:pr-[24rem] lg:pb-56 xl:pl-[20rem]' : 'h-full w-full opacity-40'}>
        <defs>
          <pattern id="mow" width="11" height="160" patternUnits="userSpaceOnUse">
            <rect width="11" height="160" fill="#28542f" />
            <rect width="5.5" height="160" fill="#2f6238" />
          </pattern>
        </defs>
        <ellipse rx="80" ry="75.5" fill="#18211d" />
        <ellipse rx={BOUNDARY.x + 3} ry={BOUNDARY.z + 3} fill="url(#mow)" />
        <ellipse rx={BOUNDARY.x} ry={BOUNDARY.z} fill="none" stroke="#f4f1e8" strokeWidth=".7" />
        <path d={`M-27.4 ${-STUMPS_Z}A27.4 27.4 0 0 1 27.4 ${-STUMPS_Z}V${STUMPS_Z}A27.4 27.4 0 0 1 -27.4 ${STUMPS_Z}Z`} fill="none" stroke="#f4f1e8" strokeOpacity=".55" strokeWidth=".4" strokeDasharray="1.4 2" />
        <rect x="-1.9" y="-11.3" width="3.8" height="22.6" fill="#bfa777" />
        {FIELDERS.map((f) => dot(f.x, f.z, bowl, f.name))}
        {dot(KEEPER.x, KEEPER.z, bowl, 'keeper')}
        {dot(-0.7, -13, bowl, 'bowler')}
        {dot(-0.6, 8.6, bat, 'striker')}
        {dot(1.8, -9, bat, 'non-striker')}
        <circle ref={ball} r="1.1" fill="#fff" stroke="#0a0f0d" strokeWidth=".3" opacity="0" />
      </svg>
    </div>
  )
}
