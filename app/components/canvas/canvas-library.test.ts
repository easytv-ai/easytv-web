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
      canExtend: false, canUpscale: false, t: (key: string) => key,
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

it('画布从顶栏发布作品，弹窗里上传视频，不再从节点右键发布', () => {
  const page = readFileSync('app/pages/canvas/index.vue', 'utf8')
  const modal = readFileSync('app/components/studio/StudioPublishModal.vue', 'utf8')
  const workspace = readFileSync('app/components/canvas/CanvasWorkspace.vue', 'utf8')
  expect(page).toContain("t('studio.publish.title')")
  expect(page).toContain('openPublish')
  expect(page).toContain('<StudioPublishModal')
  expect(page).toContain(':asset="null"')
  expect(modal).toContain('accept="video/*"')
  expect(modal).toContain("t('studio.publish.dropVideo')")
  expect(modal).toContain('upload-source="upload"')
  expect(modal).toContain('upload-source="cover"')
  expect(menu).not.toContain('发布为作品')
  expect(workspace).not.toContain('onNodeMenuPublish')
  expect(workspace).not.toContain('StudioPublishModal')
})

it('技能内容编辑器是目录 + SKILL.md 双栏', () => {
  const md = readFileSync('app/components/studio/StudioSkillMarkdown.vue', 'utf8')
  expect(md).toContain('studio.skillEditor.mdDir')
  expect(md).toContain('studio.skillEditor.mdFile')
  expect(md).toContain('v-md-preview')
})

it('技能、作品和风格的本地附件不走普通素材上传', () => {
  const component = (path: string) => readFileSync('app/components/' + path + '.vue', 'utf8')
  for (const path of ['studio/StudioPublishModal', 'studio/StudioWorkEditModal', 'canvas/CanvasStyleEditModal'])
    expect(component(path)).toContain('upload-source="cover"')
  expect(component('studio/StudioSkillEditor')).toContain(':accept="[\'image\', \'video\']"')
  expect(component('studio/StudioSkillEditor')).toContain('upload-source="cover"')
  expect(component('studio/StudioSkillEditor')).toContain("video ? 'skill_video' : 'cover'")
  expect(component('studio/StudioSkillEditor')).toContain('metaOnly')
  expect(component('studio/StudioSkillEditor')).not.toContain('<StudioSkillAgent')
  expect(component('studio/StudioSkillEditor')).not.toContain('studio.skillEditor.flowToggle')
  expect(component('studio/StudioSkillEditor')).not.toContain('studio.skillEditor.visibilityLabel')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.submitPlaza')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.sceneLabel')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.howtoLabel')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.outputLabel')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.sceneRequired')
  expect(component('studio/StudioSkillEditor')).toContain('isGenericSkillHowto')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.howtoRequired')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.outputRequired')
  expect(component('studio/StudioSkillEditor')).toContain('toPlaza && !hasCover.value')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.coverHintPlaza')
  expect(component('studio/StudioSkillEditor')).toContain('stripSkillFrontmatter')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.contentLabel')
  expect(component('studio/StudioSkillEditor')).toContain('StudioSkillMarkdown')
  expect(component('studio/StudioSkillEditor')).toContain('studio.skillEditor.mdOptimize')
  expect(component('studio/StudioSkillEditor')).not.toContain('studio.skillEditor.categoryRequired')
  const skillModal = component('studio/StudioSkillModal')
  expect(skillModal).toContain('studio.skillEditor.briefLabel')
  expect(skillModal).toContain('studio.skillEditor.introLabel')
  expect(skillModal).toContain('studio.skillEditor.sceneLabel')
  expect(skillModal).toContain('studio.skillEditor.howtoLabel')
  expect(skillModal).toContain('studio.skillEditor.outputLabel')
  expect(skillModal).toContain('StudioSkillMarkdown')
  expect(skillModal).not.toContain('studio.shared.skillInstruction')
  const chat = component('canvas/CanvasChat')
  expect(chat).toContain('studio.skillCreate.chatTitle')
  expect(chat).toContain('startSkillAuthoring')
  expect(chat).toContain('skillAuthorStarterAsk')
  expect(chat).toContain('skillApi.author')
  expect(chat).toContain(':meta-only="skillAuthorEditorMeta"')
  expect(chat).toContain('canvas-chat__skill-card')
  expect(chat).toContain('studio.skillEditor.cardEdit')
  expect(chat).toContain('studio.skillEditor.cardSave')
  expect(chat).toContain('studio.skillEditor.cardAttach')
  expect(chat).toContain('studio.skillEditor.askSubmit')
  expect(chat).toContain('skillAuthorFollowUpAsk')
  expect(chat).toContain('skillAuthorFixAsk')
  expect(chat).toContain('skillAuthorWantsFix(raw, t)')
  expect(chat).toContain('skillAuthorSettled(raw, t)')
  expect(chat).toContain('skillAuthorIsClosingAsk')
  expect(chat).toContain('skillAuthorIsClosingAsk(ask, t) || !!skillAuthorMd.value')
  expect(chat).toContain('skillCoachActive')
  expect(chat).toContain('resumeSkillAuthoringFrom')
  expect(chat).toContain('skillCoach: true')
  expect(chat).not.toContain('canvas-chat__author-btns')
  expect(chat).not.toContain('studio.skillEditor.exitAuthor')
  expect(chat).not.toContain('studio.skillEditor.doneAction')
  expect(component('canvas/CanvasAssetPicker')).toContain("props.uploadSource === 'cover' && props.accept.includes('video')")
  const picker = component('canvas/CanvasAssetPicker')
  expect(picker).toContain('assetApi.upload(file, undefined, source)')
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
