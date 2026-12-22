import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compile, createSSRApp } from 'vue'
import { parse } from 'vue/compiler-sfc'
import { renderToString } from 'vue/server-renderer'

const menu = readFileSync('app/components/canvas/CanvasNodeMenu.vue', 'utf8')
const workspace = readFileSync('app/components/canvas/CanvasWorkspace.vue', 'utf8')
const render = compile(parse(menu).descriptor.template!.content, { isCustomElement: tag => tag === 'UIcon' })

function renderMenu(saveDestination?: 'personal' | 'team', deleteOnly = false) {
  return renderToString(createSSRApp({
    render,
    setup: () => ({
      x: 0, y: 0, locked: false, deleteOnly, saveDestination, cmd: 'Ctrl+',
      canViewPano: false, canSetCover: false, hasVideoOps: false, canRetake: false,
      canExtend: false, canUpscale: false, canPublish: false, t: (key: string) => key,
    }),
  }))
}

describe('画布保存到资产库', () => {
  it('按当前空间展示入口，不给无目标和只允许删除的节点展示', async () => {
    expect(await renderMenu('team')).toContain('assets.library.saveTeam')
    expect(await renderMenu('personal')).toContain('assets.library.savePersonal')
    expect(await renderMenu()).not.toContain('assets.library.save')
    expect(await renderMenu('team', true)).not.toContain('assets.library.save')
  })

  it('只读、跟练和锁定时不提供保存目标，弹窗同时核对资产 ID 和当前地址', () => {
    const guard = workspace.slice(workspace.indexOf('const nodeMenuAsset ='), workspace.indexOf('const assetSaveTarget ='))
    expect(guard).toContain('props.readonly || practiceLocked.value || canvasLocked.value')
    expect(guard).toContain('canvasNodeLibraryAsset(selectedNodes.value, id)')
    expect(workspace).toContain('@save-asset="onNodeMenuSaveAsset"')
    expect(workspace).toContain(':asset-id="assetSaveTarget.id"')
    expect(workspace).toContain(':expected-url="assetSaveTarget.url"')
  })
})

it('技能、作品和风格的本地附件不走普通素材上传', () => {
  const component = (path: string) => readFileSync('app/components/' + path + '.vue', 'utf8')
  for (const path of ['studio/StudioPublishModal', 'studio/StudioWorkEditModal', 'canvas/CanvasStyleEditModal'])
    expect(component(path)).toContain('upload-source="cover"')
  expect(component('studio/StudioSkillEditor')).toContain("pickerTarget === 'video' ? 'skill_video' : 'cover'")
  expect(component('studio/StudioSkillEditor')).toContain('<StudioSkillAgent')
  const distill = component('studio/StudioSkillDistillModal')
  expect(distill).toContain('upload-source="skill_video"')
  expect(distill).toContain("assetApi.upload(clip.file, undefined, 'skill_video')")
  const picker = component('canvas/CanvasAssetPicker')
  expect(picker).toContain('assetApi.upload(file, undefined, props.uploadSource)')
  expect(picker).toContain("if (props.autoUpload || props.uploadSource)")
})

it('导演台自动封面和主体分析帧分开上传，已有封面且场景未改时跳过截图', () => {
  const director = readFileSync('app/pages/canvas/director.vue', 'utf8')
  const preview = director.slice(director.indexOf('async function snapshotCardPreview'), director.indexOf('function prepareLeave'))
  expect(preview).toMatch(/!sceneChanged && node\.data\.previewUrl\)\)\s+return\s+const dataUrl = await stageRef/)
  expect(preview).toContain("assetApi.upload(file, undefined, 'auxiliary')")
  const extract = readFileSync('app/components/studio/StudioSubjectExtract.vue', 'utf8')
  expect(extract).toContain("assetApi.upload(frame.file, undefined, 'media')")
})
