import { describe, expect, it } from 'vitest'
import { assetBaseName, clipMediaName, mediaStem, nodeMediaBase, suggestedMediaName, versionTag, type NamedMedia } from './canvas-media-name'
import { scrubTime } from './media-hover'

const tr = (key: string) => key
const info: NamedMedia = {
  id: 34, name: '纸船 · V02.mp4', user_id: 2, type: 'video', source: 'generated', created_at: 20, duration: 5,
  node_name: '纸船', node_version: 2, node_canvas_id: 1, node_key: 'v', node_base: '红船出海',
}
const nodes = new Map([['v', { title: '靠岸', assetId: 92 }], ['copy', { title: '开头', assetId: 34 }]])
const clip = { name: '旧片段', assetId: 34 }
describe('画布媒体名称', () => {
  it('上传、手改和编号', () => {
    expect(mediaStem('红船.第二场.MOV')).toBe('红船.第二场')
    expect(mediaStem('版本 2.0')).toBe('版本 2.0')
    expect(nodeMediaBase('video-2', { kind: 'video', label: '视频节点 7' }, undefined, tr)).toBe('视频 02')
    expect(nodeMediaBase('video-2', { kind: 'video', label: 'GT17974155.mp4' }, info, tr)).toBe('纸船')
    expect(assetBaseName({ ...info, name_manual: true, name: '定稿.mp4' })).toBe('定稿')
    expect(versionTag(101)).toBe('V101')
  })
  it('分镜、上游、提示词，排除模型及任务号', () => {
    expect(suggestedMediaName({ tag: '镜三', label: '视频节点 2' }, '纸船')).toBe('镜三')
    expect(suggestedMediaName({ label: 'Seedance 2.0', cameraMove: '推近' }, '纸船')).toBe('纸船 · 推近')
    expect(suggestedMediaName({ label: '视频节点 1' }, '', '红船漂流，夕阳西下')).toBe('红船漂流')
    expect(suggestedMediaName({ label: 'GT1234567890.mp4' }, '', '不公开', false)).toBe('')
  })
  it('旧版跟源节点改名，复制品、手工资产名和其他画布独立', () => {
    expect(clipMediaName(clip, info, 1, nodes)).toBe('靠岸 · V02')
    expect(clipMediaName(clip, info, 2, nodes)).toBe('纸船 · V02')
    expect(clipMediaName({ ...clip, sourceNodeId: 'copy' }, info, 1, nodes)).toBe('开头 · V02')
    expect(clipMediaName(clip, { ...info, name_manual: true, name: '精剪' }, 1, nodes)).toBe('精剪 · V02')
    expect(clipMediaName(clip, info, 1, new Map([['v', { title: '' }]]))).toBe('红船出海 · V02')
  })
  it('上传引用被替换时保留剪入快照', () => {
    const upload = { ...info, node_canvas_id: undefined, node_version: undefined, node_name: undefined, name: '船.mp4' }
    expect(clipMediaName({ ...clip, sourceNodeId: 'v' }, upload, 1, nodes)).toBe('旧片段')
    expect(clipMediaName(clip, upload, 1, nodes, 'copy')).toBe('开头')
    expect(clipMediaName(clip, upload, 1, nodes)).toBe('船')
  })
  it('预览位置不越界', () => {
    expect(scrubTime(20, 10, 20, 5)).toBe(2.5)
    expect(scrubTime(0, 10, 20, 5)).toBe(0)
    expect(scrubTime(50, 10, 20, 5)).toBeLessThan(5)
    expect(scrubTime(50, 10, 20, Infinity)).toBe(0)
  })
})
