import type { GenerationTask } from '~/types/creative'
import type { BriefMediaModels, BriefPath, ChatMediaConfirmCard } from './canvas-chat-brief'
import { startHiddenAwarePoll } from './hidden-poll'

export type TextRun =
  | { kind: 'agent' }
  | { kind: 'dialogue', refs?: ChatMediaConfirmCard['refs'], batch?: { title: string, models?: BriefMediaModels } }
  | { kind: 'briefAsk', script: string }
  | { kind: 'briefDraft', title: string, path: BriefPath }
  | { kind: 'briefDoc', title: string, stage: 'anchors' | 'board', path: BriefPath, picks: string }

type ChatRow = {
  role: string
  pending?: boolean
  taskId?: number
  textRun?: TextRun
  undoToken?: number
  planState?: string
}

/** pending 是临时界面状态，服务端会丢弃整条。只有已拿到任务编号的回复能恢复。 */
export function savedChatRows<T extends ChatRow>(rows: T[]): T[] {
  const saved: T[] = []
  for (const row of rows) {
    const waiting = row.role === 'assistant' && row.textRun && Number.isSafeInteger(row.taskId) && Number(row.taskId) > 0
    if (row.pending && !waiting)
      continue
    const copy = { ...row }
    delete copy.pending
    delete copy.undoToken
    if (!waiting)
      delete copy.textRun
    if (copy.planState === 'applying')
      copy.planState = 'ready'
    saved.push(copy)
  }
  return saved
}

/** 判断队列条目时不能把审片、提示词反推等普通文本任务误认成画布对话。 */
export function agentTaskQuestion(task: Pick<GenerationTask, 'type' | 'params' | 'node_id'>) {
  const agent = task.params?.agent as { question?: unknown } | undefined
  return task.type === 'text' && !task.node_id && typeof agent?.question === 'string' ? agent.question.trim() : ''
}

/** 只读原任务。慢请求与页面重新可见触发的轮询不能并行收尾，切换会话后丢弃晚到结果。 */
export function watchTextTask(opts: {
  taskId: number
  canvasId: number
  get: (taskId: number) => Promise<GenerationTask | null>
  progress?: (text: string) => void
  settled: (task: GenerationTask | null) => void
}) {
  let stopped = false
  let checking = false
  let failures = 0
  const stop = () => {
    stopped = true
    clear()
  }
  const tick = async () => {
    if (stopped || checking)
      return
    checking = true
    try {
      const task = await opts.get(opts.taskId).catch(() => null)
      if (stopped)
        return
      if (!task && ++failures < 5)
        return
      if (!task || task.id !== opts.taskId || task.type !== 'text' || Number(task.canvas_id || 0) !== opts.canvasId) {
        stop()
        opts.settled(null)
        return
      }
      failures = 0
      if (task.status === 'pending' || task.status === 'running') {
        // 运行中的 result_text 已经是后端整理过的思考文字。只在成功后取完整计划。
        const text = task.result_text?.trim()
        if (text && !text.startsWith('{'))
          opts.progress?.(text)
        return
      }
      stop()
      opts.settled(task)
    }
    finally {
      checking = false
    }
  }
  const clear = startHiddenAwarePoll(tick, opts.progress ? 800 : 2000)
  void tick()
  return stop
}
