import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import { followChatEnd } from './canvas-chat-scroll'

describe('画布 Agent 流式滚动', () => {
  it('思考框上翻后连续更新保留位置，手动到底后恢复跟随', async () => {
    const box = { clientHeight: 76, scrollHeight: 176, scrollTop: 100 }
    const append = async () => {
      followChatEnd(box)
      box.scrollHeight += 23
      await nextTick()
    }
    await append()
    expect(box.scrollTop).toBe(123)
    box.scrollTop = 40
    await append()
    await append()
    expect(box.scrollTop).toBe(40)
    box.scrollTop = 168.5
    await append()
    expect(box.scrollTop).toBe(192)
  })

  it('思考框首次撑开时，外层正在回看的聊天记录不跳到底', async () => {
    const body = { clientHeight: 400, scrollHeight: 900, scrollTop: 160 }
    const trace = { clientHeight: 76, scrollHeight: 76, scrollTop: 0 }
    followChatEnd(body)
    followChatEnd(trace)
    body.scrollHeight += 76
    trace.scrollHeight += 46
    await nextTick()
    expect(body.scrollTop).toBe(160)
    expect(trace.scrollTop).toBe(46)
  })

  it('更新排队后发生的上翻也优先于自动滚动', async () => {
    const body = { clientHeight: 400, scrollHeight: 900, scrollTop: 500 }
    followChatEnd(body)
    body.scrollTop = 470
    body.scrollHeight += 100
    await nextTick()
    expect(body.scrollTop).toBe(470)
  })
})
