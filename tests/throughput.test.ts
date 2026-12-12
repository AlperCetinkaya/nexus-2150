import { expect, it } from 'vitest'
import { duration, throughput, transmission, tutorialObjective } from '../src/storyUI'

it('uses fictional throughput units at the exact gigabit boundary', () => {
  expect(throughput(0)).toBe('0 Mbps')
  expect(throughput(4.8)).toBe('480 Mbps')
  expect(throughput(9.9999)).toBe('999 Mbps')
  expect(throughput(10)).toBe('1.00 Gbps')
  expect(throughput(22)).toBe('2.20 Gbps')
  expect(throughput(32)).toBe('3.20 Gbps')
})

it('displays completed centiseconds across a minute rollover', () => {
  expect(duration(0)).toBe('0:00.00')
  expect(duration(7199 / 120)).toBe('0:59.99')
  expect(duration(7200 / 120)).toBe('1:00.00')
  expect(duration(168.29)).toBe('2:48.29')
})

it('teaches the jump and mount at the point of use', () => {
  expect(tutorialObjective('wake', 480)).toContain('WASD')
  expect(tutorialObjective('run', 445)).toContain('Shift')
  expect(tutorialObjective('jump', 375)).toContain('Sprint')
  expect(tutorialObjective('jump', 363)).toContain('Space')
  expect(tutorialObjective('mount', 325)).not.toContain('F to mount')
  expect(tutorialObjective('mount', 300)).toContain('F to mount')
})

it('keeps purge and thermal warnings higher priority than timed narration', () => {
  expect(transmission('boot', 'wake', 10, 0, 0, false, 0, 0, false)?.[0]).toBe('TRACE-07')
  expect(transmission('boot', 'run', 450, 0, 4, false, 0, 0, false)?.[0]).toBe('ARCHITECT')
  expect(transmission('purge', 'drive', 4300, 11, 0, false, 0, 80, true)?.[1]).toContain('Purge')
  expect(transmission('survive', 'drive', 4900, 11, 5, false, 5, 77, false)?.[1]).toContain('Release Shift')
  expect(transmission('survive', 'drive', 5100, 11, 7, false, 7, 60, true)?.[1]).toContain('40%')
})
