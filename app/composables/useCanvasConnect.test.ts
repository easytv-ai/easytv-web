import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import type { CanvasFlowNode } from '~/utils/canvas-group'
import { canvasFollowPromptFromText, canvasIsAutoConnectedPrompt, useCanvasConnect } from './useCanvasConnect'

describe('canvasIsAutoConnectedPrompt', () => {
  it('只认连线自动写入的提示词', () => {
    expect(canvasIsAutoConnectedPrompt('@图片1 一个角色')).toBe(true)
    expect(canvasIsAutoConnectedPrompt('参考 @图片节点')).toBe(true)
    expect(canvasIsAutoConnectedPrompt('@文本2 对白')).toBe(true)
    expect(canvasIsAutoConnectedPrompt('手写的提示词')).toBe(false)
    expect(canvasIsAutoConnectedPrompt('图片1 不是自动前缀')).toBe(false)
  })
})

function makeStore(prompt: string, upstreamText = '一段上游文本') {
  const nodes = ref<CanvasFlowNode[]>([
    { id: 'text-1', type: 'text', position: { x: 0, y: 0 }, data: { kind: 'text', label: '文本', content: upstreamText } as any },
    { id: 'image-1', type: 'image', position: { x: 0, y: 200 }, data: { kind: 'image', label: '图片', content: '', prompt } as any },
  ])
  const edges = ref<Array<{ source: string, target: string }>>([])
  const connect = useCanvasConnect({
    nodes,
    edges,
    findNode: id => nodes.value.find(node => node.id === id),
    updateNodeData: (id, patch) => {
      const node = nodes.value.find(item => item.id === id)
      if (node?.data)
        Object.assign(node.data as object, patch)
    },
    addEdges: (edge: any) => {
      edges.value.push({ source: edge.source, target: edge.target })
    },
    defaultEdgeOptions: { type: 'default', animated: false },
    pushHistory: () => {},
    nodePlainText: node => String((node.data as any).content || ''),
  })
  const promptOf = () => String((nodes.value[1]!.data as any).prompt)
  return { connect, promptOf, nodes, edges }
}

const link = { source: 'text-1', target: 'image-1', sourceHandle: 'out', targetHandle: 'in' }

describe('爆款复刻的原片和拉片文本', () => {
  const result = '{"shots":[{"start":0,"end":3,"text":"奔跑"}]}'

  function remakeStore(prompt = '') {
    const store = makeStore(prompt, result)
    const [text, video] = store.nodes.value
    Object.assign(text!.data!, { tag: 'Timestamped prompts' })
    Object.assign(video!, { id: 'video-1', type: 'video' })
    Object.assign(video!.data!, { kind: 'video', content: 'https://cdn.example/up.mp4', assetId: 8 })
    store.edges.value.push({ source: 'video-1', target: 'text-1' })
    return { ...store, video: video!, text: text! }
  }

  it('拉片完成、重新选中、再编辑文本都不回写原片', () => {
    const { connect, promptOf, text, video } = remakeStore()
    Object.assign(text.data!, { viralAnalysis: { sourceAssetId: 8 } })
    connect.followConnectedText('text-1', '', result)
    expect(promptOf()).toBe('')
    connect.syncConnectedPrompt('video-1')
    expect(promptOf()).toBe('')
    Object.assign(text.data!, { content: '改过的镜头' })
    connect.followConnectedText('text-1', result, '改过的镜头')
    expect(promptOf()).toBe('')
    expect(connect.connectedTextPrompt('video-1')).toBe('')
    expect(connect.isSourceAssetNode(video)).toBe(true)
    expect(connect.neighborIds('video-1')).toEqual(['text-1'])
  })

  it('旧画布仅忽略原样回填的拉片正文，不改写保存的数据', () => {
    const { connect, video, promptOf } = remakeStore(result)
    connect.syncConnectedPrompt('video-1')
    expect(connect.isSourceAssetNode(video)).toBe(true)
    expect(promptOf()).toBe(result)
    Object.assign(video.data!, { prompt: '手写提示词' })
    expect(connect.isSourceAssetNode(video)).toBe(false)
    Object.assign(video.data!, { prompt: result, taskId: 42, taskStatus: 'succeeded' })
    expect(connect.isSourceAssetNode(video)).toBe(false)
  })

  it('同一份拉片文本仍能作为另一个视频的输入', () => {
    const { connect, nodes, edges, video } = remakeStore()
    nodes.value.push({ ...video, id: 'video-2', data: { kind: 'video', content: '', label: '视频', prompt: '', mode: 'idle' } })
    edges.value.push({ source: 'text-1', target: 'video-2' })
    connect.followConnectedText('text-1', '', result)
    expect(connect.connectedTextPrompt('video-2')).toBe(result)
    expect(connect.connectedTextPrompt('video-1')).toBe('')
  })
})

describe('neighborIds', () => {
  it('双向按连线顺序返回，重复边保留，自环只记一次，调用方修改结果不影响后续读取', () => {
    const { connect, edges } = makeStore('')
    edges.value = [
      { source: 'a', target: 'b' },
      { source: 'c', target: 'a' },
      { source: 'a', target: 'a' },
      { source: 'a', target: 'b' },
    ]
    connect.neighborIds('a').reverse()
    expect(connect.neighborIds('a')).toEqual(['b', 'c', 'a', 'b'])
    expect(connect.neighborIds('b')).toEqual(['a', 'a'])
    expect(connect.neighborIds('missing')).toEqual([])
  })

  it('增删连线、重连端点和整图替换后立即更新', () => {
    const { connect, edges } = makeStore('')
    expect(connect.connectedTextPrompt('image-1')).toBe('')
    edges.value.push({ ...link })
    expect(connect.connectedTextPrompt('image-1')).toBe('一段上游文本')
    edges.value[0]!.target = 'image-2'
    expect(connect.connectedTextPrompt('image-1')).toBe('')
    expect(connect.neighborIds('text-1')).toEqual(['image-2'])
    edges.value.pop()
    expect(connect.neighborIds('text-1')).toEqual([])
    edges.value = [{ source: 'image-1', target: 'text-1' }]
    expect(connect.connectedTextPrompt('image-1')).toBe('一段上游文本')
  })

  it('连续查询不同节点时复用邻接表', () => {
    const { connect, edges } = makeStore('')
    let reads = 0
    edges.value.push({
      get source() {
        reads++
        return 'a'
      },
      target: 'b',
    })
    expect(connect.neighborIds('a')).toEqual(['b'])
    const afterBuild = reads
    expect(connect.neighborIds('b')).toEqual(['a'])
    expect(reads).toBe(afterBuild)
  })
})

describe('canvasFollowPromptFromText', () => {
  it('提示词原样是旧的上游文本：换成新正文，不拼接旧文', () => {
    expect(canvasFollowPromptFromText('一段上游文本', '一段上游文本', '改过的文本', '改过的文本')).toBe('改过的文本')
    expect(canvasFollowPromptFromText('一段上游文本', '一段上游文本', '一段上游文本加一句', '一段上游文本加一句')).toBe('一段上游文本加一句')
    expect(canvasFollowPromptFromText('', '', '新写的', '新写的')).toBe('新写的')
  })

  it('手拖连线追加过的：只换上游那一段，用户写的留着', () => {
    expect(canvasFollowPromptFromText('用户写的\n\n一段上游文本', '一段上游文本', '改过的文本', '改过的文本')).toBe('用户写的\n\n改过的文本')
    expect(canvasFollowPromptFromText('用户写的\n\n一段上游文本', '一段上游文本', '', '')).toBe('用户写的')
  })

  it('完全手写的提示词不动', () => {
    expect(canvasFollowPromptFromText('完全手写的提示词', '一段上游文本', '改过的文本', '改过的文本')).toBeNull()
    expect(canvasFollowPromptFromText('镜头 3：雨夜街道，特写', '整篇剧本……', '整篇剧本改了一个字……', '整篇剧本改了一个字……')).toBeNull()
  })

  it('上游只有一两个字、撞上手写内容里的同样字眼：不动', () => {
    expect(canvasFollowPromptFromText('夜晚的街道', '夜', '清晨', '清晨')).toBeNull()
  })

  it('多个上游文本：只有原样等于旧拼接时才整段换', () => {
    expect(canvasFollowPromptFromText('甲\n\n乙', '乙', '丙', '甲\n\n丙', '甲\n\n乙')).toBe('甲\n\n丙')
  })

  it('已经是当前正文时不再写一次', () => {
    expect(canvasFollowPromptFromText('改过的文本', '一段上游文本', '改过的文本', '改过的文本')).toBeNull()
  })

  it('撤销把文本改回去：提示词已随快照还原，不再被盖', () => {
    // 手写提示词 + 文本从「新」退回「旧」
    expect(canvasFollowPromptFromText('完全手写的提示词', '改过的文本', '一段上游文本', '一段上游文本')).toBeNull()
    // 追加过的提示词随快照还原成带旧文的样子
    expect(canvasFollowPromptFromText('用户写的\n\n一段上游文本', '改过的文本', '一段上游文本', '一段上游文本')).toBeNull()
  })
})

describe('followConnectedText', () => {
  it('文本改了之后图片提示词跟着换成新正文', () => {
    const { connect, promptOf, nodes } = makeStore('一段上游文本')
    connect.linkNodes(link, { mode: 'append' })
    expect(promptOf()).toBe('一段上游文本')
    ;(nodes.value[0]!.data as { content: string }).content = '改过的文本'
    connect.followConnectedText('text-1', '一段上游文本', '改过的文本')
    expect(promptOf()).toBe('改过的文本')
  })

  it('下游是手写提示词（软连线的分镜图）：改上游文本不动它', () => {
    const { connect, promptOf, nodes } = makeStore('镜头 3：雨夜街道，特写')
    connect.linkNodes(link, { force: false })
    ;(nodes.value[0]!.data as { content: string }).content = '改过的文本'
    connect.followConnectedText('text-1', '一段上游文本', '改过的文本')
    expect(promptOf()).toBe('镜头 3：雨夜街道，特写')
  })

  it('把上游文本清空：手写提示词不会被清掉', () => {
    const { connect, promptOf, nodes } = makeStore('镜头 3：雨夜街道，特写')
    connect.linkNodes(link, { force: false })
    ;(nodes.value[0]!.data as { content: string }).content = ''
    connect.followConnectedText('text-1', '一段上游文本', '')
    expect(promptOf()).toBe('镜头 3：雨夜街道，特写')
  })

  it('下游节点锁定：不跟', () => {
    const { connect, promptOf, nodes } = makeStore('一段上游文本')
    connect.linkNodes(link, { mode: 'append' })
    ;(nodes.value[1]!.data as { locked?: boolean }).locked = true
    ;(nodes.value[0]!.data as { content: string }).content = '改过的文本'
    connect.followConnectedText('text-1', '一段上游文本', '改过的文本')
    expect(promptOf()).toBe('一段上游文本')
  })
})

describe('linkNodes 追加模式', () => {
  it('下游提示词为空：直接填上游文本', () => {
    const { connect, promptOf } = makeStore('')
    expect(connect.linkNodes(link, { mode: 'append' })).toBe('replaced')
    expect(promptOf()).toBe('一段上游文本')
  })

  it('下游是自动写入的提示词：整个替换', () => {
    const { connect, promptOf } = makeStore('@图片1 自动同步的')
    expect(connect.linkNodes(link, { mode: 'append' })).toBe('replaced')
    expect(promptOf()).toBe('一段上游文本')
  })

  it('用户手写的提示词：追加到末尾，再连同样文本不重复', () => {
    const { connect, promptOf } = makeStore('用户写的提示词')
    expect(connect.linkNodes(link, { mode: 'append' })).toBe('appended')
    expect(promptOf()).toBe('用户写的提示词\n\n一段上游文本')
    expect(connect.syncConnectedPrompt('image-1', 'append')).toBeNull()
    expect(connect.linkNodes(link, { mode: 'append' })).toBeNull()
    expect(promptOf()).toBe('用户写的提示词\n\n一段上游文本')
  })

  it('force:true 仍然覆盖用户提示词', () => {
    const { connect, promptOf } = makeStore('用户写的提示词')
    expect(connect.linkNodes(link, { force: true })).toBe('replaced')
    expect(promptOf()).toBe('一段上游文本')
    const soft = makeStore('用户写的提示词')
    expect(soft.connect.linkNodes(link, { force: false })).toBeNull()
    expect(soft.promptOf()).toBe('用户写的提示词')
  })
})

describe('linkNodes 边延迟落地', () => {
  it('addEdges 异步生效时，下一拍再同步一次并回调', async () => {
    const nodes = ref<CanvasFlowNode[]>([
      { id: 'text-1', type: 'text', position: { x: 0, y: 0 }, data: { kind: 'text', label: '文本', content: '上游文本' } as any },
      { id: 'image-1', type: 'image', position: { x: 0, y: 200 }, data: { kind: 'image', label: '图片', content: '', prompt: '用户写的' } as any },
    ])
    const edges = ref<Array<{ source: string, target: string }>>([])
    const appended: string[] = []
    const connect = useCanvasConnect({
      nodes,
      edges,
      findNode: id => nodes.value.find(node => node.id === id),
      updateNodeData: (id, patch) => {
        const node = nodes.value.find(item => item.id === id)
        if (node?.data)
          Object.assign(node.data as object, patch)
      },
      // 模拟 vue-flow：变更走队列，同步这一刻 edges 里还没有
      addEdges: (edge: any) => { queueMicrotask(() => edges.value.push({ source: edge.source, target: edge.target })) },
      defaultEdgeOptions: { type: 'default', animated: false },
      pushHistory: () => {},
      nodePlainText: node => String((node.data as any).content || ''),
      onPromptAppended: () => appended.push('yes'),
    })
    const results: string[] = []
    expect(connect.linkNodes(link, { mode: 'append', onLater: r => results.push(String(r)) })).toBe(null)
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(results).toEqual(['appended'])
    expect(String((nodes.value[1]!.data as any).prompt)).toBe('用户写的\n\n上游文本')
  })
})

describe('detachLinkedRef', () => {
  function videoStore() {
    const nodes = ref<CanvasFlowNode[]>([
      {
        id: 'image-1',
        type: 'image',
        position: { x: 0, y: 0 },
        data: { kind: 'image', label: '图片', content: 'https://cdn/a.png', assetId: 3, prompt: '' } as any,
      },
      {
        id: 'video-1',
        type: 'video',
        position: { x: 200, y: 0 },
        data: {
          kind: 'video',
          label: '视频',
          content: '',
          prompt: '',
          refAssetId: 3,
          refUrl: 'https://cdn/a.png',
          lastAssetId: 3,
          lastUrl: 'https://cdn/a.png',
        } as any,
      },
    ])
    const connect = useCanvasConnect({
      nodes,
      edges: ref([]),
      findNode: id => nodes.value.find(node => node.id === id),
      updateNodeData: (id, patch) => {
        const node = nodes.value.find(item => item.id === id)
        if (node?.data)
          Object.assign(node.data as object, patch)
      },
      addEdges: () => {},
      defaultEdgeOptions: { type: 'default', animated: false },
      pushHistory: () => {},
      nodePlainText: () => '',
    })
    const video = () => nodes.value[1]!.data as any
    return { connect, video }
  }

  it('剪断连线后，接收节点上从这条线抄来的参考和尾帧一起消失', () => {
    const { connect, video } = videoStore()
    connect.detachLinkedRef({ source: 'image-1', target: 'video-1' })
    expect(video().refUrl).toBe('')
    expect(video().refAssetId).toBeUndefined()
    expect(video().lastUrl).toBe('')
    expect(video().lastAssetId).toBeUndefined()
  })

  it('反向连线同样清；自己上传的参考不跟着线消失', () => {
    const { connect, video } = videoStore()
    video().refItems = [{ assetId: 3, url: 'https://cdn/a.png' }]
    connect.detachLinkedRef({ source: 'video-1', target: 'image-1' })
    expect(video().refUrl).toBe('https://cdn/a.png')
    expect(video().refAssetId).toBe(3)
    expect(video().lastUrl).toBe('')
  })

  it('参考不是这条线上的图片时不动', () => {
    const { connect, video } = videoStore()
    video().refAssetId = 9
    video().refUrl = 'https://cdn/other.png'
    video().lastAssetId = undefined
    video().lastUrl = ''
    connect.detachLinkedRef({ source: 'image-1', target: 'video-1' })
    expect(video().refUrl).toBe('https://cdn/other.png')
    expect(video().refAssetId).toBe(9)
  })
})

describe('锁定节点不能连', () => {
  it('isValidConnection 两端任一锁定就拒绝', () => {
    const { connect, nodes } = makeStore('用户写的提示词')
    expect(connect.isValidConnection(link)).toBe(true)
    ;(nodes.value[1]!.data as { locked?: boolean }).locked = true
    expect(connect.isValidConnection(link)).toBe(false)
  })

  it('左侧对左侧、右侧对右侧都不算参考线', () => {
    const { connect } = makeStore('用户写的提示词')
    expect(connect.isValidConnection({ source: 'image-2', target: 'image-1', sourceHandle: 'in', targetHandle: 'in' })).toBe(false)
    expect(connect.isValidConnection({ source: 'image-2', target: 'image-1', sourceHandle: 'out', targetHandle: 'out' })).toBe(false)
  })

  it('connectSelected 跳过锁定目标，不追加提示词', () => {
    const { connect, promptOf, nodes } = makeStore('用户写的提示词')
    nodes.value[0]!.selected = true
    nodes.value[1]!.selected = true
    ;(nodes.value[1]!.data as { locked?: boolean }).locked = true
    connect.connectSelected()
    expect(promptOf()).toBe('用户写的提示词')
  })
})
