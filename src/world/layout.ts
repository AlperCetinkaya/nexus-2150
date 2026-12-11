import { towerSolids } from './towers'

type Point = [number, number, number]

export interface Solid {
  id: string
  center: Point
  size: Point
  /** XYZ Euler angles in radians. */
  rotation: Point
}

export interface Deck {
  id: string
  start: Point
  width: number
  length: number
  /** Clockwise from -Z, with pitch positive uphill. */
  heading: number
  pitch: number
  radius?: number
}

const pi = Math.PI
const radius = 32
const depth = 1.2

function straight(id: string, start: Point, width: number, run: number, heading = 0, rise = 0): Deck {
  return { id, start, width, length: Math.hypot(run, rise), heading, pitch: Math.atan2(rise, run) }
}

function bend(id: string, start: Point, heading: number): Deck {
  return { ...straight(id, start, 18, pi * radius, heading), radius }
}

export const decks = [
  straight('dock', [0, 0, 14], 28, 36),
  straight('rise', [0, 0, -22], 18, 22, 0, 4.4),
  straight('bus', [0, 4.4, -44], 18, 58),
  bend('north', [0, 4.4, -102], 0),
  straight('split', [64, 4.4, -102], 18, 28, pi),
  straight('launch', [68, 4.4, -74], 10, 12, pi, 3),
  straight('bypass', [58.5, 4.4, -74], 7, 22, pi),
  straight('landing', [64, 4.4, -52], 18, 22, pi),
  straight('descent', [64, 4.4, -30], 18, 22, pi, -4.4),
  straight('return', [64, 0, -8], 18, 22, pi),
  bend('south', [64, 0, 14], pi),
  straight('cache', [9, 4.4, -78], 4.5, 46, pi / 2),
  // Short precision jumping route for runners west of the launch dock.
  straight('step1', [-19, 0.7, -6], 7, 7),
  straight('step2', [-21, 1.4, -15], 8, 8),
  straight('step3', [-20, 2.1, -25], 8, 8),
  straight('step4', [-18, 2.9, -35], 8, 8),
  straight('step5', [-14, 3.7, -45], 8, 8),
]

/** Common coordinates for visual strips, markings and physics. */
export function point(d: Deck, right: number, travel: number, up = 0): Point {
  const [x, y, z] = d.start
  const yaw = d.heading + (d.radius ? travel / d.radius : 0)
  const forward = travel * Math.cos(d.pitch) - up * Math.sin(d.pitch)
  const offset = d.radius ? right - d.radius : right
  return [
    x + offset * Math.cos(yaw) + (d.radius ? d.radius * Math.cos(d.heading) : forward * Math.sin(yaw)),
    y + travel * Math.sin(d.pitch) + up * Math.cos(d.pitch),
    z + offset * Math.sin(yaw) + (d.radius ? d.radius * Math.sin(d.heading) : -forward * Math.cos(yaw)),
  ]
}

function block(id: string, center: Point, size: Point, yaw = 0, pitch = 0): Solid {
  return { id, center, size, rotation: [pitch, -yaw, 0] }
}

export const obstacles = [
  block('port', [-5.8, 5.3, -60], [4.5, 1.8, 2]),
  block('starboard', [5.8, 5.3, -91], [4.5, 1.8, 2]),
  block('chicane', [58, 5.3, -93], [4, 1.8, 2]),
  block('exit', [69, 0.9, 2], [5, 1.8, 2]),
]

const surfaces: Solid[] = []
for (const d of decks) {
  if (!d.radius) {
    // XYZ Euler order reverses the pitch on the southbound ramps.
    surfaces.push(block(d.id, point(d, 0, d.length / 2, -depth / 2), [d.width, depth, d.length],
      d.heading, d.pitch * Math.cos(d.heading)))
    continue
  }

  // Overlap the flat boxes at the inside edge. Outer-edge chord error < 5 cm.
  const slices = 32
  const angle = pi / slices
  const span = 2 * (d.radius + d.width / 2) * Math.tan(angle / 2)
  for (let i = 0; i < slices; i++) {
    const t = (i + 0.5) * d.length / slices
    const yaw = d.heading + (i + 0.5) * angle
    surfaces.push(block(d.id + i, point(d, 0, t, -depth / 2), [d.width, depth, span], yaw))
    obstacles.push(block('wall-' + d.id + i, point(d, -8.6, t, 0.68), [0.8, 1.36, span], yaw))
  }
}

for (const side of [-1, 1]) {
  obstacles.push(
    block('beacon-' + side, [side * 10.8, 3, -18.5], [2.6, 6, 3]),
    block('relay-' + side, [side * 12, 1.7, 6], [2.8, 3.4, 4]),
  )
}

export const solids: Solid[] = [...surfaces, ...obstacles, ...towerSolids]
