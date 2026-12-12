import { expect, it } from 'vitest'
import { Clock } from '../src/clock'
import { STEP } from '../src/sim/player'

const noop = () => {}

it.each([8, 24, 30, 60, 120, 144, 240])('retains full elapsed time at %i FPS', fps => {
  const clock = new Clock(STEP)
  clock.resume(100)
  for (let i = 1; i <= fps * 5; i++) clock.advanceTo(100 + i * 1000 / fps, noop)
  expect(clock.elapsedSeconds).toBeCloseTo(5, 9)
  expect(clock.simulationSeconds).toBe(5)
  expect(clock.eligible).toBe(true)
  expect(clock.discardedSeconds).toBe(0)
})

it('charges the entire stall and never earns back record eligibility until reset', () => {
  const clock = new Clock(STEP)
  let steps = 0
  clock.resume(500)
  clock.advanceTo(5500, () => steps++)
  expect(steps).toBe(18)
  expect(clock.elapsedSeconds).toBe(5)
  expect(clock.discardedSeconds).toBeCloseTo(4.85)
  clock.advanceTo(5800, () => steps++)
  expect(steps).toBe(36)
  expect(clock.discardedSeconds).toBeCloseTo(5)
  clock.advanceTo(5810, noop)
  expect(clock.eligible).toBe(false)
  expect(clock.invalidReason).toBe('stall')
  expect(clock.elapsedSeconds).toBeCloseTo(clock.simulationSeconds + clock.alpha * STEP + clock.discardedSeconds)
  clock.reset()
  expect(clock.eligible).toBe(true)
  expect(clock.discardedSeconds + clock.simulationSeconds + clock.elapsedSeconds + clock.alpha).toBe(0)
})

it('preserves the sub-tick remainder and excludes the entire pause from elapsed time', () => {
  const clock = new Clock(STEP)
  clock.resume(5)
  clock.pause(17, noop)
  expect(clock.invalidReason).toBe('pause')
  const frozen = clock.alpha
  clock.advanceTo(60000, () => { throw Error('advanced while paused') })
  expect(clock.alpha).toBe(frozen)
  clock.resume(60000)
  const times: number[] = []
  clock.advanceTo(60008, time => times.push(clock.deadlineMs(time)))
  expect(times).toHaveLength(1)
  expect(times[0]).toBeCloseTo(60004.66667)
  expect(clock.simulationSeconds).toBe(2 * STEP)
  expect(clock.elapsedSeconds).toBeCloseTo(0.02)
  expect(clock.discardedSeconds).toBe(0)
  expect(clock.eligible).toBe(false)
})

it('stops a catch-up frame at failure and restarts without backdating the new run', () => {
  const clock = new Clock(STEP)
  clock.resume(10)
  clock.advanceTo(130, () => clock.invalidate('failure'))
  clock.advanceTo(200, noop)
  expect(clock.elapsedSeconds).toBeCloseTo(STEP)
  expect(clock.simulationSeconds).toBe(STEP)
  clock.reset()
  clock.resume(15000)
  clock.advanceTo(15001, noop)
  expect(clock.simulationSeconds).toBe(0)
  expect(clock.elapsedSeconds).toBeCloseTo(0.001)
})

it.each([-1, NaN, Infinity])('rejects bad time %s without poisoning the accumulator', seconds => {
  const clock = new Clock(STEP)
  clock.advance(seconds, false, noop)
  expect(clock.invalidReason).toBe('invalid-time')
  clock.advance(STEP, false, noop)
  expect(clock.simulationSeconds).toBe(STEP)
})

it('retains active time and the original timing fault across a retry and stops on the final tick', () => {
  const clock = new Clock(STEP)
  clock.resume(0)
  clock.advanceTo(505, noop)
  clock.retry()
  expect(clock.eligible).toBe(false)
  expect(clock.invalidReason).toBe('stall')
  clock.resume(2000)
  clock.advanceTo(2100, () => clock.finish())
  expect(clock.elapsedSeconds).toBeCloseTo(0.505 + STEP)
  expect(clock.simulationSeconds + clock.discardedSeconds).toBeCloseTo(clock.elapsedSeconds)
  clock.advanceTo(5010, noop)
  expect(clock.elapsedSeconds).toBeCloseTo(0.505 + STEP)
  clock.reset()
  clock.retry()
  expect(clock.invalidReason).toBe('retry')
})
