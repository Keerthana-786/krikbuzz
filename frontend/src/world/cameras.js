// Camera data only, so HTML pages can list the modes without loading three.js

export const CAMERA_MODES = {
  broadcast: { label: 'Broadcast', pos: [2.5, 17, -84], look: [0, 0.6, 2.5], fov: 14, follow: 1 },
  aerial: { label: 'Aerial', pos: [-18, 84, -78], look: [0, 0, 2], fov: 54, follow: 0 },
  pitch: { label: 'Pitch', pos: [7.6, 2.1, -1.5], look: [0, 1.05, 5.2], fov: 48, follow: 0.5 },
  bowler: { label: 'Bowler', pos: [0.55, 3.1, -28], look: [0, 1, 8], fov: 22, follow: 0.6 },
  batsman: { label: 'Batsman', pos: [-1.55, 2.15, 12.4], look: [0.15, 1.1, -10], fov: 52, follow: 0.7 },
  boundary: { label: 'Boundary', pos: [-65, 3.4, -20], look: [0, 1.6, 2], fov: 22, follow: 0.7 },
}

// Interactive exhibits stand on the outfield here and face the rope
export const EXHIBIT = { x: -34, z: 28 }
const len = Math.hypot(EXHIBIT.x, EXHIBIT.z)
export const EXHIBIT_YAW = Math.atan2(EXHIBIT.x, EXHIBIT.z)
/** A point relative to the exhibit: `out` metres towards the rope, `side` to the viewer's right. */
export const exhibitPoint = (out, y, side = 0) => {
  const ux = EXHIBIT.x / len
  const uz = EXHIBIT.z / len
  return [EXHIBIT.x + ux * out + uz * side, y, EXHIBIT.z + uz * out - ux * side]
}

/**
 * Where the camera stands for each page. `shift` moves the subject on screen, as a fraction of
 * the viewport [right, up], leaving room for the page's panels: [desktop, mobile].
 */
const NONE = [[0, 0], [0, 0]]
export const STATIONS = {
  live: { shift: [[-0.12, 0.08], [0, 0.16]] },
  predictions: { pos: exhibitPoint(18.5, 5.4), look: exhibitPoint(0, 1.5), fov: 42, shift: [[0.24, 0], [0, 0.28]] },
  leaderboard: { pos: exhibitPoint(18, 4), look: exhibitPoint(0, 2.4), fov: 42, shift: [[0.24, 0], [0, 0.26]] },
  analytics: { pos: exhibitPoint(32, 13), look: exhibitPoint(0, 2.4), fov: 42, shift: [[0.24, 0.02], [0, 0.27]] },
  ask: { pos: exhibitPoint(10, 3), look: exhibitPoint(0, 2.7), fov: 42, shift: [[0.22, 0], [0, 0.3]] },
  chat: { pos: [92, 13.4, 24], look: [8, 0, -6], fov: 50, shift: [[0.03, 0.05], [0, 0.32]] },
  cinema: { pos: [0, 24, 8], look: [0, 43.5, 116], fov: 40, shift: [[0, 0.24], [0, 0.3]] },
  auth: { pos: [0, 1.75, -69.4], look: [0, 6.5, 0], fov: 62, shift: [[0.2, 0], [0, 0.2]] },
  profile: { pos: [54, 15, -58], look: [0, 0, 6], fov: 44, shift: [[0.18, 0], [0, 0.2]] },
  lost: { pos: [-62.5, 0.75, -20], look: [-58.5, 0.5, -17], fov: 46, shift: NONE },
}

/** Landing page: the camera flies through these as the visitor scrolls. */
export const LANDING = [
  { pos: [0, 8.5, -66], look: [0, 9.5, 10], fov: 52 },
  { pos: [-15, 3.2, -30], look: [0, 1.4, 4], fov: 40 },
  { pos: [6, 1.9, -2], look: [0, 1.2, 8.6], fov: 44 },
  { pos: [40, 22, 40], look: [-10, 2, -10], fov: 50 },
  { pos: [0, 26, 14], look: [0, 42, 116], fov: 46 },
]
