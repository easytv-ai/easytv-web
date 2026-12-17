import { ref } from 'vue'

export const slowTaskCount = ref(0)

// 等待超过五分钟后降频并提示，继续查询同一个任务，不重新提交。
export async function waitForResult<T>(check: () => Promise<T | undefined>, alive: () => boolean) {
  const start = Date.now()
  let slow = false
  try {
    while (alive()) {
      await new Promise(resolve => setTimeout(resolve, slow ? 5000 : 2000))
      if (!alive())
        break
      const result = await check()
      if (!alive())
        break
      if (result !== undefined)
        return result
      if (!slow && Date.now() - start >= 300_000) {
        slow = true
        slowTaskCount.value++
      }
    }
    return null
  }
  finally {
    if (slow)
      slowTaskCount.value--
  }
}
