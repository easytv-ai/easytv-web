import { describe, expect, it } from 'vitest'
import { nextSkillBatch, SKILL_PICK_COUNT } from './canvas-chat-skills'

function skills(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: i + 1 }))
}

/** Fisher-Yates 在 random≈1 时不交换，顺序保持原样 */
const stay = () => 0.999999

describe('nextSkillBatch', () => {
  it('先换上还没看过、且不在当前这批里的', () => {
    const pool = skills(12)
    const next = nextSkillBatch(pool, [1, 2, 3, 4], [1, 2, 3, 4], stay)
    expect(next.items.map(item => item.id)).toEqual([5, 6, 7, 8])
    expect(next.seenIds).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('看完一轮后从当前这批之外重新开始', () => {
    const pool = skills(12)
    const seen = pool.map(item => item.id)
    const next = nextSkillBatch(pool, [9, 10, 11, 12], seen, stay)
    expect(next.items.map(item => item.id)).toEqual([1, 2, 3, 4])
    expect(new Set(next.seenIds)).toEqual(new Set([1, 2, 3, 4, 9, 10, 11, 12]))
  })

  it('剩下的不足四条时，用没在看的补满，避免原样再出一次', () => {
    const pool = skills(6)
    const next = nextSkillBatch(pool, [1, 2, 3, 4], [1, 2, 3, 4], stay)
    expect(next.items.map(item => item.id)).toEqual([5, 6, 1, 2])
    expect(next.items).toHaveLength(SKILL_PICK_COUNT)
  })

  it('总共不超过四条时不换', () => {
    const pool = skills(3)
    const next = nextSkillBatch(pool, [1, 2, 3], [1, 2, 3], stay)
    expect(next.items.map(item => item.id)).toEqual([1, 2, 3])
  })

  it('空列表给出空结果', () => {
    expect(nextSkillBatch([], [], [])).toEqual({ items: [], seenIds: [] })
  })
})
