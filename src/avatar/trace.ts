import type { Bone } from 'three'
import { Armor, alloy, amber, carbon, rubber, shell, trace } from './armor'

function leg(a: Armor, hip: Bone, s: number) {
  const thigh = a.attach(hip, s * 10, 0, 0)
  a.plate(rubber, [[-46, 5.3, 5.3], [-29, 7.5, 8], [-9, 9.6, 10.5], [4, 7.4, 7]])
  a.plate(carbon, [[-39, 6.8, 7.4], [-31, 7.9, 8.7], [-15, 10, 11], [-10, 9.5, 10]])
  a.plate(shell, [[-36, 5, 4, -2, 2*s, -2], [-25, 7, 8, -2, 2*s], [-12, 7.9, 9, -1.5, 2*s, 3]])
  a.plate(alloy, [[-34, 1, 2, 1, 6.8*s], [-25, 1.6, 4, 1, 8*s], [-14, 2, 4.5, 1, 8.4*s]])
  a.line(trace, 0.8, [6*s, -17, 8.4], [5*s, -27, 7.7], [2*s, -31, 8.6])
  a.line(rubber, 1.35, [0, -14, 10], [0, -29, 8.5], [-2*s, -39, 6.4])
  a.plate(amber, [[-38, 6.9, 7.9], [-36.6, 7.2, 8.1]])

  const shin = a.attach(thigh, 0, -46, 0)
  a.plate(rubber, [[-47, 4, 5], [-4, 6.2, 6], [3.5, 5.8, 5.8]])
  a.plate(shell, [[-9, 4, 3, -4], [-1, 6.6, 5, -4.5], [5, 5.6, 4, -4]])
  a.plate(carbon, [[-40, 4.1, 5], [-32, 5.9, 6.5], [-15, 7.2, 8.1, 2], [-6, 6.9, 6.4]])
  a.plate(alloy, [[-36, 3, 2, -4], [-17, 6.4, 5, -2], [-10, 6.8, 5, -1, 0, 2]])
  a.plate(shell, [[-35, 2.5, 2, 4], [-17, 6.7, 6, 4], [-10, 6.2, 4.5, 4, 0, -2]])
  a.line(rubber, 1.8, [0, -13, 9.2], [0, -18, 9.6], [0, -34, 5])
  a.line(trace, 0.9, [0, -15, 10.9], [0, -19, 10.9], [0, -30, 7.8])
  a.plate(shell, [[-44, 5.7, 6.8], [-41, 5.9, 7.2], [-39, 5, 6.2]])

  const foot = a.attach(shin, 0, -46, 0)
  foot.name = s < 0 ? 'Left ankle' : 'Right ankle'
  a.plate(rubber, [[-9, 5.7, 13.1, -5], [-6, 6.3, 14.4, -5.5], [-2.5, 6, 13, -5], [2.8, 5.1, 7]])
  a.plate(shell, [[-5, 6.4, 14.1, -5.5], [-2, 6.2, 13.7, -5], [2, 5.5, 7]])
  a.line(trace, 0.8, [-3.4, -3.3, 8.3], [3.4, -3.3, 8.3])
  return { thigh, shin, foot }
}

function arm(a: Armor, chest: Bone, s: number) {
  const shoulder = a.attach(chest, s * 24.3, 33, 0)
  a.plate(rubber, [[-33, 4.8, 5], [-16, 6.5, 7], [-5, 8, 8.5], [5, 6, 6]])
  a.plate(carbon, [[-26, 5.5, 5.6], [-21, 7, 7], [-13, 7.5, 8]])
  a.plate(shell, [[-14, 6, 7], [-9, 9, 10], [3, 9.3, 11], [7.5, 5.5, 7.5, 0, -1.8*s]])
  a.plate(alloy, [[-6, 9.7, 10.6, 0, 0, -2], [2, 10, 11.6], [7.9, 5, 8, 0, -2*s]])
  a.plate(s === 1 ? amber : carbon, [[-7.5, 9.6, 10.8, 0, 0, -2], [-4, 9.9, 11.5, 0, 0, -2]])
  a.line(trace, 0.85, [-4*s, 0, 11], [2*s, 0, 11.4], [6.7*s, 0, 9.3], [9*s, 0, 6.7])
  a.line(shell, 2, [4*s, -14, 5.6], [3*s, -24, 4.4])

  const elbow = a.attach(shoulder, 0, -31, 0)
  a.plate(rubber, [[-29, 3.8, 4], [-8, 4.9, 5.7], [3.7, 4.7, 4.9]])
  a.plate(carbon, [[-24, 4.4, 4.6], [-9, 6.4, 7.4], [-4, 6, 6.2]])
  a.plate(shell, [[-23, 3, 3, 1, 1.5*s], [-10, 5.7, 7.2, 1, 1.4*s], [-3, 4, 6, 1, 2*s, 3]])
  a.line(trace, 0.82, [3*s, -6, 7.5], [3*s, -10, 8], [2*s, -20, 5.1])
  a.plate(s === -1 ? amber : alloy, [[-25, 4.3, 4.7], [-22, 4.8, 5.2]])
  // Palm, thumb and individually curled fingers
  a.plate(carbon, [[-35, 3.6, 4.6], [-31, 4, 5.3], [-27, 3.4, 3.9]])
  a.plate(shell, [[-34, 1.6, 4.2, 0, 2.5*s], [-30, 1.6, 4.3, 0, 2.5*s]])
  a.line(rubber, 1.65, [0, -30, -3], [-2*s, -35, -5.3])
  for (let j = 0; j < 4; j++) {
    const z = (j - 1.5) * 2.25
    a.line(rubber, 1.2, [1.5*s, -34, z], [s, -38, z], [-2*s, -40 + 0.45*j, z])
  }
  return { shoulder, elbow }
}

function helmet(a: Armor, chest: Bone) {
  const head = a.attach(chest, 0, 44, -2.5)
  a.plate(rubber, [[-3, 7, 7], [9, 7, 7]])
  a.plate(carbon, [[2, 6, 8.8, -3], [9, 11.2, 14], [22, 12.4, 14.6], [28, 8, 10.4, 1], [30, 4.6, 6.5]])
  // Wraparound optical band and inset chin guard
  a.plate(rubber, [[8, 8, 9, -5], [13, 12.7, 13.8, -2.3], [20, 12.7, 13.8, -2]])
  a.line(trace, 1.25, [-11, 16, -12], [-6, 14, -16.5], [0, 13, -16.5], [6, 14, -16.5], [11, 16, -12])
  a.plate(shell, [[2, 5.8, 5, -7.8], [6, 8.7, 5.8, -8.4], [9, 6.6, 4, -10.7]])
  a.plate(alloy, [[20, 13.3, 15, -1.4], [24, 12.9, 14.5, -1], [29, 9, 11], [31, 5.5, 7]])
  a.plate(shell, [[9, 10.5, 6, 8], [17, 12, 7, 8.7], [23, 12.5, 7, 7.7], [28.7, 9, 5, 6.5]])
  for (const s of [-1, 1]) {
    a.line(carbon, 3.5, [s*10, 9, 0], [s*12.3, 18.2, 1])
    a.line(alloy, 2.6, [s*11.9, 10, -1], [s*13.1, 18.7, 1])
    a.line(trace, 0.98, [s*13.7, 16.2, 3.4], [s*11, 14, 11], [s*7, 12, 14.6])
    a.line(rubber, 1.4, [s*9, 17, 14], [s*5, 17, 15.7])
    a.line(rubber, 1.4, [s*8, 21, 13.6], [s*5, 21, 15.4])
    a.line(carbon, 1.5, [s*7.2, 25, 12], [s*5, 26, 13])
  }
  a.line(amber, 1.8, [0, 22, -15.2], [0, 29, -10], [0, 31, -5], [0, 31, 7], [0, 26, 14], [0, 21, 15.7])
  a.line(trace, 1.4, [0, 17, 15.8], [0, 11, 14.8])
  return head
}

export function buildTrace() {
  const a = new Armor()
  const hip = a.attach(null, 0, 100, 0)
  a.plate(rubber, [[-10, 10, 8], [-5, 18, 11], [5, 17, 12], [22, 13, 9]])
  a.plate(carbon, [[1, 17.5, 11.8], [7, 18.8, 12.5], [17, 13.7, 9.7]])
  a.plate(shell, [[3, 18, 12.6], [7, 19.2, 13.1]])
  a.line(amber, 1.2, [-5, 5, 12.7], [5, 5, 12.7])
  const legs = [-1, 1].map(s => leg(a, hip, s))
  const chest = a.attach(hip, 0, 13, 0)
  a.plate(rubber, [[-3, 13, 9], [10, 15, 10], [28, 22, 13], [36, 18, 11], [41, 8.5, 9]])
  a.plate(carbon, [[3, 13.7, 10.6], [16, 19, 12.5], [33, 23, 14], [39, 15, 11]])
  for (const s of [-1, 1]) {
    // Floating ribs and tapered shoulder blades
    for (let k = 0; k < 3; k++) {
      a.line(shell, 1.9, [s*5, 2 + k*5, 10.7 + k*0.5], [s*(14+k), 5 + k*5, 4])
      a.line(shell, 2, [s*3, 2 + k*5, -10.5-k*0.5], [s*(13+k), 6 + k*5, -4])
    }
    a.plate(shell, [[14, 5, 4, -8, 8*s], [24, 10.3, 7.9, -8, 10*s], [33, 10.7, 8, -7, 11*s], [39, 6, 6, -4, 13*s]])
    a.line(trace, 0.9, [s*19, 31, -13.3], [s*11, 30, -15.8], [s*6, 27, -15.9], [0, 23, -14.8])
    a.plate(shell, [[12, 2, 3, 8, 10*s], [24, 6, 6.6, 7, 14*s], [33, 6.8, 7, 6, 15*s], [39, 4.9, 6, 5, 13*s]])
    a.line(alloy, 1.7, [s*10.3, 38, 9], [s*18.7, 33, 11], [s*18, 27, 11.8])
    a.line(trace, 0.86, [s*10.6, 16, 11.6], [s*16, 22, 13.2], [s*17.8, 25.6, 12.4])
  }
  // Dorsal processor with raised, continuous 07 identifier
  a.plate(rubber, [[-4, 3.2, 3.3, 11], [15, 5.6, 4.4, 12.4], [20, 10.5, 5, 12.8], [35, 11, 5, 12.8], [39, 7, 4, 10]], 0.35)
  for (let k = 0; k < 5; k++) {
    a.plate(trace, [[-3+k*4.3, 1.2+k*0.27, 1, 14+k*0.58], [k*4.3, 1.2+k*0.27, 1, 14.6+k*0.58]])
  }
  a.line(trace, 0.95, [-2, 32, 18], [-7, 32, 18], [-7, 22, 18], [-2, 22, 18], [-2, 32, 18])
  a.line(trace, 0.95, [1, 32, 18], [7, 32, 18], [2, 21.5, 18])
  const head = helmet(a, chest)
  const arms = [-1, 1].map(s => arm(a, chest, s))
  return { mesh: a.skin(), hip, chest, head, legs, arms }
}
