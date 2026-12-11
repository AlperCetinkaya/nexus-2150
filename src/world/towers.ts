import type { Solid } from './layout'

// Bank envelopes stand past the edge of the bus. They can still be reached
// during a failed boost jump. Keep the same dimensions for art and physics.
function bank(index: number, x: number, z: number, width: number, depth: number, top: number): Solid {
  const base = -82
  return {
    id: 'tower-' + index,
    center: [x, (base + top) / 2, z],
    size: [width, top - base, depth],
    rotation: [0, 0, 0],
  }
}

export const towerSolids = [
  bank(1, 28, -23, 17, 18, 77),
  bank(2, 30, -51, 23, 14, 23),
  bank(3, 28, -96, 18, 19, 29),
  bank(4, -47, -46, 20, 23, 83),
  bank(5, -30, -89, 16, 19, 53),
  bank(6, -42, -122, 19, 26, 27),
  bank(7, -49, -6, 21, 31, 30),
  bank(8, -48, 36, 14, 20, 57),
  bank(9, -31, 74, 32, 16, 66),
  bank(10, 12, 77, 18, 19, 25),
  bank(11, 52, 74, 23, 24, 47),
  bank(12, 106, 34, 24, 22, 31),
  bank(13, 103, -10, 18, 24, 58),
  bank(14, 110, -54, 24, 34, 26),
  bank(15, 103, -100, 20, 25, 41),
  bank(16, 98, -151, 18, 27, 68),
  bank(17, 56, -175, 22, 18, 43),
  bank(18, 21, -182, 16, 26, 28),
  bank(19, -27, -179, 22, 21, 76),
]
