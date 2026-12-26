import { useSyncExternalStore } from 'react'

/**
 * Bridge between HTML pages and the persistent 3D world. Pages write what should be on show;
 * the scene reads it. It lives outside React so page updates never re-render the canvas tree
 * and the bundle for the pages does not pull in three.js.
 */
let state = {
  station: 'home', // which part of the ground the camera is at
  camera: 'broadcast', // live-match camera mode
  cameraNonce: 0, // bumps when the user re-selects a camera, to undo manual orbiting
  sheet: false, // live match details are open; on phones they cover the lower half
  immersive: false, // stadium only: page chrome hidden
  scroll: 0, // 0..1 page progress, drives the landing fly-through
  match: null, // latest official summary from the backend
  pods: null, // { choice, disabled, onSelect } prediction arena
  podium: [], // top leaderboard rows
  bars: null, // [{ short, overs }] analytics
  barFocus: null, // { series, over } hovered or tapped in the 3D chart
  thinking: false, // AI orb state
  fans: [], // latest chat messages for the lounge
}
const listeners = new Set()

export const world = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  },
  subscribe(l) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}

export function useWorld(select) {
  return useSyncExternalStore(world.subscribe, () => select(state))
}
