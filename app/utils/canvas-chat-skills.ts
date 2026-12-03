/** 空对话里一次摆出来的技能数 */
export const SKILL_PICK_COUNT = 4

/**
 * 「换一批」：优先换上还没出现过的，并且不跟当前这四条重复。
 * 池子看完后从当前这批之外重新开始。不够四条可换时，才用正在看的补满。
 */
export function nextSkillBatch<T extends { id: number }>(
  pool: readonly T[],
  currentIds: readonly number[],
  seenIds: readonly number[],
  random: () => number = Math.random,
): { items: T[], seenIds: number[] } {
  const size = Math.min(SKILL_PICK_COUNT, pool.length)
  if (size === 0)
    return { items: [], seenIds: [] }
  if (pool.length <= SKILL_PICK_COUNT)
    return { items: [...pool], seenIds: pool.map(item => item.id) }

  const showing = new Set(currentIds)
  let seen = new Set(seenIds)
  let fresh = pool.filter(item => !seen.has(item.id))
  if (!fresh.length) {
    seen = new Set(currentIds.filter(id => pool.some(item => item.id === id)))
    fresh = pool.filter(item => !seen.has(item.id))
  }
  const spare = pool.filter(item => seen.has(item.id) && !showing.has(item.id))
  const staying = pool.filter(item => showing.has(item.id))
  const items = [
    ...shuffle(fresh, random),
    ...shuffle(spare, random),
    ...shuffle(staying, random),
  ].slice(0, size)
  const nextSeen = new Set(seen)
  for (const item of items)
    nextSeen.add(item.id)
  return { items, seenIds: [...nextSeen] }
}

function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const current = copy[i]!
    copy[i] = copy[j]!
    copy[j] = current
  }
  return copy
}
