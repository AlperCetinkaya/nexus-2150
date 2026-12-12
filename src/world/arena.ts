import { point, type Solid, type Deck } from './layout'

export const drop = { start: -35, end: -76, landing: -95 }
const pi = Math.PI

function lane(id: string, start: Deck['start'], run: number, heading = 0, rise = 0, width = 18): Deck {
  return { id, start, width, length: Math.hypot(run, rise), heading, pitch: Math.atan2(rise, run) }
}
function bend(id: string, start: Deck['start'], radius: number, heading = 0): Deck {
  return { ...lane(id, start, pi * radius, heading), radius }
}

// Ordered for forward guidance. Only the two short, stacked west straights line
// up for a drop transfer. East ramps clear the crossing at the base of the loop.
export const route = [
  lane('wake', [0, 8, 494], 494),
  lane('write', [0, 8, 0], 175),
  bend('outer-north', [0, 8, -175], 54),
  lane('approach', [108, 8, -175], 20, pi),
  lane('sink', [108, 8, -155], 30, pi, -8),
  lane('chiller', [108, 0, -125], 90, pi),
  bend('outer-south', [108, 0, -35], 54, pi),
  lane('receive', [0, 0, -35], 60),
  bend('inner-north', [0, 0, -95], 32),
  lane('climb', [64, 0, -95], 9, pi),
  lane('rise', [64, 0, -86], 41, pi, 8),
  lane('relay', [64, 8, -45], 100, pi),
  bend('inner-south', [64, 8, 55], 32, pi),
  lane('rejoin', [0, 8, 55], 55),
]
// The approach and rejoin use the same physical surface.
export const arenaDecks = [...route.slice(0, -1), lane('launch', [6, 8, -98], 11, 0, 2.9, 6)]
function solid(id: string, center: Solid['center'], size: Solid['size'], yaw = 0, pitch = 0): Solid {
  return { id, center, size, rotation: [pitch, -yaw, 0] }
}

export const arenaObstacles = [
  solid('corrupt', [0, 8.4, 360], [18, 0.8, 1.1]),
  solid('adhesion', [-9.25, 11, -135], [0.7, 6, 54]),
]
export const arenaTowers: Solid[] = []
function bank(x: number, z: number, w: number, d: number, h: number) {
  arenaTowers.push(solid('tower-' + arenaTowers.length, [x, (h - 82) / 2, z], [w, h + 82, d]))
}
for (let i = 0; i < 10; i++) {
  bank(-32 - i % 3 * 8, 480 - i * 41, 19, 25, 54 + i % 4 * 17)
  bank(38 + i % 2 * 10, 495 - i * 41, 24, 27, 33 + i % 5 * 14)
}
for (let i = 0; i < 9; i++) {
  bank(-40, 63 - i * 35, 22, 24, 31 + i % 5 * 14)
  bank(147, 65 - i * 35, 19, 20, 73 - i % 4 * 14)
}
for (let i = 0; i < 6; i++) bank(-19 + i * 31, -268, 20, 23, 44 + i % 3 * 22)
bank(32, -64, 22, 26, 68)
bank(32, 47, 14, 13, 30)
bank(54, -166, 28, 21, 32)
bank(86, -61, 10, 13, 19)

const decks: Solid[] = []
for (const d of arenaDecks) {
  // A single 494 m cuboid produced a false horizontal CCD hit at its
  // midpoint in Rapier 0.21. Keep the long memory bus in short tiles.
  if (d.id === 'wake') {
    const span = d.length / 8
    for (let i = 0; i < 8; i++)
      decks.push(solid('wake-' + i, point(d, 0, (i + 0.5) * span, -0.6), [d.width, 1.2, span]))
    continue
  }
  if (!d.radius) {
    decks.push(solid(d.id, point(d, 0, d.length / 2, -0.6), [d.width, 1.2, d.length],
      d.heading, d.pitch * Math.cos(d.heading)))
    continue
  }
  const n = 48
  for (let i = 0; i < n; i++) {
    const yaw = d.heading + (i + 0.5) * pi / n
    const t = (i + 0.5) * d.length / n
    const span = 2 * (d.radius + d.width / 2) * Math.tan(pi / (2 * n))
    decks.push(solid(d.id + i, point(d, 0, t, -0.6), [d.width, 1.2, span], yaw))
  }
}
export const arenaSolids = [...decks, ...arenaObstacles, ...arenaTowers]


export const checkpoints = [
  { x: 0, y: 8, z: -170, heading: 0 },
  { x: 108, y: 8, z: -170, heading: pi },
  { x: 108, y: 0, z: -39, heading: pi },
  { x: 0, y: 0, z: -39, heading: 0 },
  { x: 0, y: 0, z: -90, heading: 0 },
  { x: 64, y: 0, z: -90, heading: pi },
]

// A low data fault on the approach and a high scan plane after deletion.
// Both leave open lateral paths. Only crossings inside the lit volume damage the process.
export const corruption = [
  { x: 108, z: -51, low: 0, high: 0.72, halfWidth: 3.2, purged: false },
  { x: 64, z: 39, low: 8.5, high: 10.8, halfWidth: 4.5, purged: true },
]
