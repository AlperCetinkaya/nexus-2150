import { SkinnedMesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Avatar } from '../src/avatar'
import { PlayerState } from '../src/sim/player'

function rig() {
  const avatar = new Avatar()
  const state = new PlayerState()
  const board = avatar.root.getObjectByName('Data Surfer')!
  const left = avatar.root.getObjectByName('Left ankle')!
  const right = avatar.root.getObjectByName('Right ankle')!

  function animate(frames: number, steer = 0) {
    for (let i = 0; i < frames; i++) {
      state.tick += 2
      avatar.update(state, 1 / 60, steer)
      avatar.root.updateMatrixWorld(true)
    }
  }
  return { avatar, state, board, left, right, animate }
}

describe('TRACE-07 rig', () => {
  it('alternates foot placement during a running cycle', () => {
    const { state, left, right, animate } = rig()
    state.velocity.z = -8.5
    const offsets = []
    const pos = new Vector3()
    for (let i = 0; i < 30; i++) {
      animate(1)
      offsets.push(left.getWorldPosition(pos).z - right.getWorldPosition(pos).z)
    }
    expect(Math.max(...offsets)).toBeGreaterThan(0.6)
    expect(Math.min(...offsets)).toBeLessThan(-0.6)
  })

  it('unfolds beneath the rider and keeps both feet planted in a banked boost', () => {
    const { state, board, left, right, animate } = rig()
    state.riding = true
    animate(7)
    expect(board.scale.z).toBeGreaterThan(0)
    expect(board.scale.z).toBeLessThan(1)
    state.velocity.z = -32
    state.boosting = true
    state.normal.set(0, 1, 0.2).normalize()
    animate(42, 1)
    expect(board.visible).toBe(true)
    expect(board.scale.z).toBe(1)
    for (const ankle of [left, right]) {
      const sole = ankle.localToWorld(new Vector3(0, -0.09, 0))
      expect(board.worldToLocal(sole).y).toBeCloseTo(0, 5)
    }
    state.riding = state.boosting = false
    animate(20)
    expect(board.visible).toBe(false)
  })

  it('restores the idle pose after a jump and reset without replacing the skeleton', () => {
    const { state, board, avatar, animate } = rig()
    avatar.update(state, 0, 0)
    avatar.root.updateMatrixWorld(true)
    const mesh = avatar.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
    const pose = () => mesh.skeleton.bones.flatMap(bone => bone.matrixWorld.toArray())
    const initial = pose()
    state.riding = true
    state.grounded = false
    animate(60)
    expect(pose()).not.toEqual(initial)
    expect(pose().every(Number.isFinite)).toBe(true)
    avatar.reset()
    avatar.update(new PlayerState(), 0, 0)
    avatar.root.updateMatrixWorld(true)
    expect(pose()).toEqual(initial)
    expect(board.visible).toBe(false)
    avatar.dispose()
  })
})
