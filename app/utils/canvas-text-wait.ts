import taskApi from '~/api/task'
import { waitForResult } from '~/utils/task-wait'

export async function waitCanvasText(taskId: number, alive: () => boolean, fallback: string) {
  const task = await waitForResult(async () => {
    const res = await taskApi.get(taskId)
    if (!res?.success || !res.data) {
      if (res && !('transportError' in res) && !('statusCode' in res && Number(res.statusCode) >= 500))
        throw new Error(res.message || fallback)
      return undefined
    }
    if (res.data.status === 'pending' || res.data.status === 'running')
      return undefined
    return res.data
  }, alive)
  if (!task)
    throw new Error('cancelled')
  if (task.status !== 'succeeded')
    throw new Error(task.error_msg || fallback)
  return String(task.result_text || '')
}
