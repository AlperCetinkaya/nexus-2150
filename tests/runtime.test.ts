import { expect, it } from 'vitest'
import { Clock } from '../src/clock'
import { parseSettings } from '../src/settings'

it.each([30, 60, 75, 144, 165])('advances 120 ticks over a second at %i FPS', fps => {
  const clock = new Clock(1 / 120)
  let ticks = 0
  for (let i = 0; i < fps; i++) {
    const alpha = clock.advance(1 / fps, false, () => ticks++)
    expect(alpha).toBeGreaterThanOrEqual(0)
    expect(alpha).toBeLessThan(1)
  }
  expect(ticks).toBe(120)
})

it('freezes interpolation on pause and bounds catch-up', () => {
  const clock = new Clock(1 / 120)
  let ticks = 0
  const tick = () => ticks++
  clock.advance(1 / 240, false, tick)
  expect(clock.advance(100, true, tick)).toBeCloseTo(0.5)
  expect(ticks).toBe(0)
  clock.reset()
  expect(clock.advance(8, false, tick)).toBeCloseTo(0)
  expect(ticks).toBe(18)
})

it('rejects corrupt or out of range settings and honors valid preferences', () => {
  const defaults = parseSettings(null)
  expect(parseSettings('{')).toEqual(defaults)
  expect(parseSettings('{"resolution":999,"high":"true","shake":-2,"master":0}', true))
    .toEqual({ ...defaults, reduced: true, master: 0 })
})
