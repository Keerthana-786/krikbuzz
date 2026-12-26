import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * A procedural cricketer: a flat set of joint numbers solved into matrices, drawn through one
 * InstancedMesh per body part. Local frame: the figure faces +z, its left side is +x.
 */
const THIGH = 0.44
const SHIN = 0.44
const UPPER = 0.29
const FORE = 0.27
const SHOULDER = { x: 0.205, y: 0.46 }

export const REST = {
  x: 0, z: 0, yaw: 0, lift: 0,
  lean: 0.03, tilt: 0, twist: 0, head: 0,
  hLx: 0, hLz: 0.05, kL: 0.04, hRx: 0, hRz: -0.05, kR: 0.04,
  sLx: 0, sLz: 0.12, eL: -0.2, sRx: 0, sRz: -0.12, eR: -0.2,
}
export const JOINTS = Object.keys(REST).filter((k) => !['x', 'z', 'yaw'].includes(k))

const M = () => new THREE.Matrix4()
const DOWN = new THREE.Vector3(0, -1, 0)
const root = M(), torso = M(), node = M(), local = M()
const e = new THREE.Euler(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion()
const v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
const S = new THREE.Vector3(), E = new THREE.Vector3(), T = new THREE.Vector3(), dir = new THREE.Vector3(), pole = new THREE.Vector3()
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3()

const place = (parent, x, y, z, rx = 0, ry = 0, rz = 0) =>
  node.copy(parent).multiply(local.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one))

/** `p` holds joint values; `grip` ({ g, d } in torso space) puts both hands on a bat. */
export function solveRig(p, grip, scale, emit) {
  const reach = (hx, hz, k) => THIGH * Math.cos(hx) * Math.cos(hz) + SHIN * Math.cos(hx + k)
  const hip = Math.max(reach(p.hLx, p.hLz, p.kL), reach(p.hRx, p.hRz, p.kR)) + 0.05
  root.compose(v.set(p.x, p.lift, p.z), q.setFromEuler(e.set(0, p.yaw, 0)), one.setScalar(scale))
  one.setScalar(1)

  for (const [side, hx, hz, k] of [[1, p.hLx, p.hLz, p.kL], [-1, p.hRx, p.hRz, p.kR]]) {
    const s = side > 0 ? 'L' : 'R'
    place(root, side * 0.095, hip, 0, hx, 0, hz)
    emit('thigh' + s, node)
    torso.copy(node)
    place(torso, 0, -THIGH, 0, k)
    emit('shin' + s, node)
    torso.copy(node)
    // Keep the boot level with the ground whatever the shin is doing
    place(torso, 0, -SHIN, 0, -(hx + k) * 0.8)
    emit('boot' + s, node)
  }

  place(root, 0, hip, 0, p.lean, p.twist, p.tilt)
  torso.copy(node)
  emit('torso', torso)
  place(torso, 0, 0.6, 0.01, p.head - p.lean * 0.6)
  emit('head', node)

  for (const side of [1, -1]) {
    const s = side > 0 ? 'L' : 'R'
    S.set(side * SHOULDER.x, SHOULDER.y, 0)
    if (grip) {
      // Two-bone IK: top hand (left) sits higher on the handle
      T.copy(grip.g).addScaledVector(grip.d, side > 0 ? -0.05 : 0.05)
      dir.copy(T).sub(S)
      const d = Math.min(dir.length(), UPPER + FORE - 0.005)
      dir.normalize()
      T.copy(S).addScaledVector(dir, d)
      const cos = (UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d)
      pole.set(side * 0.9, -0.35, -0.5).addScaledVector(dir, -pole.dot(dir)).normalize()
      E.copy(S).addScaledVector(dir, UPPER * cos).addScaledVector(pole, UPPER * Math.sqrt(Math.max(0, 1 - cos * cos)))
      q.setFromUnitVectors(DOWN, v.copy(E).sub(S).normalize())
      q2.setFromUnitVectors(DOWN, v.copy(T).sub(E).normalize())
    } else {
      q.setFromEuler(e.set(p['s' + s + 'x'], 0, p['s' + s + 'z'], 'ZXY'))
      e.order = 'XYZ'
      E.copy(DOWN).multiplyScalar(UPPER).applyQuaternion(q).add(S)
      q2.setFromAxisAngle(X.set(1, 0, 0), p['e' + s]).premultiply(q)
    }
    emit('upper' + s, node.copy(torso).multiply(local.compose(S, q, one)))
    emit('fore' + s, node.copy(torso).multiply(local.compose(E, q2, one)))
    if (side < 0 && !grip) {
      // Bat carried in the right hand
      place(node, 0, -FORE - 0.02, 0.02, -0.9)
      emit('bat', node)
    }
  }

  if (grip) {
    Y.copy(grip.d).negate().normalize()
    Z.set(1, 0, 0).addScaledVector(Y, -Y.x)
    if (Z.lengthSq() < 0.01) Z.set(0, 0, 1).addScaledVector(Y, -Y.z)
    Z.normalize()
    X.crossVectors(Y, Z)
    local.makeBasis(X, Y, Z).setPosition(grip.g)
    emit('bat', node.copy(torso).multiply(local))
  }
}

/* -------------------------------- geometry -------------------------------- */

function limb(r1, r2, len) {
  const pts = []
  for (let i = 0; i <= 3; i++) pts.push(new THREE.Vector2(r1 * Math.sin((i / 3) * (Math.PI / 2)), r1 * Math.cos((i / 3) * (Math.PI / 2))))
  pts.push(new THREE.Vector2(r1 * 0.98, -len * 0.4))
  for (let i = 0; i <= 3; i++) pts.push(new THREE.Vector2(r2 * Math.cos((i / 3) * (Math.PI / 2)), -len - r2 * Math.sin((i / 3) * (Math.PI / 2))))
  return new THREE.LatheGeometry(pts.reverse(), 9)
}
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

export function buildGeometries() {
  return {
    torso: lathe([[0.001, -0.09], [0.13, -0.07], [0.162, 0], [0.158, 0.12], [0.168, 0.24], [0.198, 0.38], [0.205, 0.46], [0.165, 0.525], [0.07, 0.56], [0.001, 0.565]]).scale(1.06, 1, 0.68),
    trim: lathe([[0.066, 0.545], [0.078, 0.575], [0.06, 0.59]], 12).scale(1.05, 1, 0.9),
    head: mergeGeometries([
      new THREE.SphereGeometry(0.105, 16, 12).scale(0.92, 1.16, 1).translate(0, 0.115, 0.012),
      new THREE.CylinderGeometry(0.052, 0.06, 0.13, 10).translate(0, -0.015, -0.005),
      new THREE.SphereGeometry(0.016, 6, 5).translate(0, 0.1, 0.117),
    ]),
    cap: mergeGeometries([
      new THREE.SphereGeometry(0.114, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.1).scale(0.95, 0.95, 1.05).translate(0, 0.148, 0.005),
      new THREE.CylinderGeometry(0.085, 0.085, 0.012, 14, 1, false, -Math.PI / 2, Math.PI).scale(0.95, 1, 1.15).translate(0, 0.152, 0.095),
    ]),
    hat: mergeGeometries([
      new THREE.CylinderGeometry(0.1, 0.112, 0.1, 14).translate(0, 0.21, 0.005),
      new THREE.CylinderGeometry(0.19, 0.195, 0.014, 18).translate(0, 0.165, 0.005),
    ]),
    helmet: mergeGeometries([
      new THREE.SphereGeometry(0.138, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.75).scale(0.94, 1.05, 1.08).translate(0, 0.128, -0.002),
      new THREE.CylinderGeometry(0.1, 0.1, 0.014, 14, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 0.95).translate(0, 0.165, 0.09),
    ]),
    grille: mergeGeometries([0.02, 0.055, 0.09].map((y) => new THREE.TorusGeometry(0.125, 0.006, 4, 14, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI).scale(0.95, 1, 1.15).translate(0, y, 0.01))),
    upper: limb(0.062, 0.05, 0.2),
    fore: mergeGeometries([limb(0.046, 0.034, 0.22), new THREE.SphereGeometry(0.045, 8, 6).scale(0.8, 1.25, 1).translate(0, -FORE - 0.01, 0.005)]),
    glove: new THREE.SphereGeometry(0.07, 10, 8).scale(0.95, 1.2, 1).translate(0, -FORE, 0.01),
    mitt: new THREE.SphereGeometry(0.095, 10, 8).scale(1, 1.25, 0.6).translate(0, -FORE - 0.02, 0.02),
    thigh: limb(0.095, 0.066, THIGH - 0.02),
    shin: limb(0.068, 0.044, SHIN - 0.05),
    boot: mergeGeometries([box(0.088, 0.075, 0.24, 0, 0, 0.055), new THREE.SphereGeometry(0.045, 8, 6).scale(1, 0.85, 1.1).translate(0, 0, 0.17)]),
    pad: mergeGeometries([
      new THREE.CylinderGeometry(0.105, 0.085, 0.42, 10, 1, false, -1.35, 2.7).translate(0, -0.19, 0.006),
      new THREE.SphereGeometry(0.098, 10, 8).scale(1, 1, 0.8).translate(0, 0.02, 0.035),
      new THREE.CylinderGeometry(0.095, 0.105, 0.16, 10, 1, false, -1.2, 2.4).translate(0, 0.12, 0.03),
    ]),
    // Origin at the grip, blade hanging down -y, face towards +z
    bat: mergeGeometries([box(0.108, 0.54, 0.036, 0, -0.48, 0), box(0.05, 0.5, 0.03, 0, -0.46, -0.026), box(0.07, 0.06, 0.034, 0, -0.19, 0)]),
    handle: new THREE.CylinderGeometry(0.018, 0.018, 0.32, 8).translate(0, -0.03, 0),
  }
}
