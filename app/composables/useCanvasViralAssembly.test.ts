import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useCanvasViralAssembly } from './useCanvasViralAssembly'
import { viralAccentTimes, viralAssignDialogue, viralAudioAccents, viralCuesFromSrt } from '~/utils/canvas-viral-audio'
import type { CanvasFlowNode } from '~/utils/canvas-group'
import type { CanvasNodeData } from '~/utils/canvas-node-kinds'
import type { MergeVideoClip } from '~/utils/canvas-video-merge'

describe('复刻自动拼接', () => {
  it('按生成顺序等待有效结果，跳过其他画布和失败任务，忙时排队，完成后不重复执行', async () => {
    const clip = (id: string): CanvasFlowNode & { data: CanvasNodeData } => ({
      id, position: { x: 0, y: 0 },
      data: { kind: 'video', mode: 'idle', label: id, content: '/videos/' + id + '.mp4', prompt: '', taskStatus: 'succeeded' },
    })
    const first = clip('b')
    first.data.viralAssembly = { canvasId: 1, ids: ['b', 'a'] }
    const nodes = ref([clip('a'), first])
    const scope = effectScope()
    const running = ref(false)
    const canvas = ref(2)
    const finish = vi.fn(() => { nodes.value[1]!.data.viralAssembly = undefined })
    const merge = vi.fn(async (_clips: MergeVideoClip[], current: () => boolean) => {
      expect(current()).toBe(true)
      running.value = true
      await nextTick()
      running.value = false
    })
    scope.run(() => useCanvasViralAssembly({ nodes, canvasId: () => canvas.value, running, blocked: () => false, merge, finish }))
    nodes.value[0]!.data.taskStatus = 'failed'
    canvas.value = 1
    await nextTick()
    expect(merge).not.toHaveBeenCalled()
    running.value = true
    nodes.value[0]!.data.taskStatus = 'succeeded'
    await nextTick()
    expect(merge).not.toHaveBeenCalled()
    running.value = false
    await vi.waitFor(() => expect(finish).toHaveBeenCalledWith('b'))
    expect(merge.mock.calls[0]![0].map(item => item.id)).toEqual(['b', 'a'])
    expect(merge).toHaveBeenCalledTimes(1)
    scope.stop()
  })
})

describe('复刻音频分析', () => {
  it('静音与持续声音不反复触发，仅保留明显的响度突增', () => {
    const pcm = new Float32Array(3000)
    expect(viralAudioAccents(pcm, 1000)).toEqual([])
    pcm.fill(0.6, 500, 1200)
    pcm.fill(0.6, 2150, 2500)
    const times = viralAudioAccents(pcm, 1000)
    expect(times).toEqual([0.5, 2.15])
    expect(viralAccentTimes(times, { start: 2, end: 3 })).toEqual([0.15])
  })

  it('跨镜口播仅写入重叠时间最长的镜头，保留手动内容', () => {
    const cues = viralCuesFromSrt('1\r\n00:00:00,900 --> 00:00:01,600\r\n开场\r\n\r\n2\r\n00:00:02,000 --> 00:00:02,900\r\n收尾')
    const shots = [0, 1, 2].map(start => ({ start, end: start + 1, text: '画面', dialogue: start === 2 ? '自定义' : undefined }))
    expect(viralAssignDialogue(shots, cues).map(shot => shot.dialogue)).toEqual(['', '开场', '自定义'])
  })
})
