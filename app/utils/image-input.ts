import type { GenerationModel } from '~/types/creative'

/** 图片模型能不能带参考图 / 原图（后端 model_price.image_input，API.md 11.4） */
export function supportsImageRefs(model?: Pick<GenerationModel, 'image_input'> | null) {
  return model?.image_input === 'edits' || model?.image_input === 'url'
}

/**
 * 给图片编辑挑模型：优先用当前默认模型；它不支持就按清单顺序找第一个支持的已定价模型。
 * 带蒙版的局部修改只有 edits 方式（OpenAI 图像模型）支持。找不到返回空串。
 */
export function isImageEditModel(model: GenerationModel, needMask: boolean) {
  return model.type === 'image' && model.priced
    && (needMask ? model.image_input === 'edits' : supportsImageRefs(model))
}

export function listImageEditModels(list: GenerationModel[], needMask: boolean) {
  return list.filter(item => isImageEditModel(item, needMask))
}

export function pickImageEditModel(list: GenerationModel[], preferred: string, needMask: boolean) {
  const current = list.find(m => m.model === preferred)
  if (current && isImageEditModel(current, needMask))
    return current.model
  return listImageEditModels(list, needMask)[0]?.model ?? ''
}

/** 画布默认图模：已定价的图片模型优先，没有再取清单里第一条图片模型 */
export function preferredImageModel(list: GenerationModel[]) {
  return list.find(item => item.type === 'image' && item.priced)?.model
    || list.find(item => item.type === 'image')?.model
    || ''
}

/** 三视图报价：和提交同一条图片编辑模型 */
export function pickCanvasImageEditModel(list: GenerationModel[]) {
  return pickImageEditModel(list, preferredImageModel(list), false)
}

/**
 * 去除背景、多视角共用：后台指定了（growth.remove_bg_model）且能带原图就用它，否则按定价顺序取第一个。
 * 工具条和角度面板上的积分必须读这一条，和提交一致。
 */
export function pickRemoveBgModel(list: GenerationModel[], preferred?: string | null) {
  const want = String(preferred || '').trim()
  return pickImageEditModel(list, want || preferredImageModel(list), false)
}

/** 打光固定用 Qwen Image 3.0 Pro。清单里没有、未定价或带不了原图时，退回通用图片编辑模型。 */
export const LIGHT_IMAGE_MODEL = 'qwen-image-3.0-pro'

export function pickLightModel(list: GenerationModel[]) {
  const pinned = list.find(item => item.model === LIGHT_IMAGE_MODEL)
  if (pinned && isImageEditModel(pinned, false))
    return pinned.model
  return pickCanvasImageEditModel(list)
}

/** gpt-image 系 edits 最大边 1536，出不了 2K / 4K。 */
export function isGptImageModel(model: string) {
  const name = model.split('/').pop()?.toLowerCase() ?? ''
  return name.startsWith('gpt-image') || name.startsWith('chatgpt-image')
}

/** 当前网关令牌调不通 qwen-image-edit，图片高清不要选它。 */
function isBlockedUpscaleModel(model: string) {
  const name = model.split('/').pop()?.toLowerCase() ?? ''
  return name.includes('qwen-image-edit')
}

function isSeedreamModel(model: string) {
  return (model.split('/').pop()?.toLowerCase() ?? '').includes('seedream')
}

/**
 * 图片高清要出 2K / 4K，并带上原图。
 * 不用 gpt-image（封顶 1536），也不用 qwen-image-edit（网关鉴权失败）。
 * 有 Seedream 就用它，否则用当前默认模型，再否则用清单里第一个能带原图的。
 */
export function listImageUpscaleModels(list: GenerationModel[]) {
  return listImageEditModels(list, false).filter(item => !isGptImageModel(item.model) && !isBlockedUpscaleModel(item.model))
}

export function pickImageUpscaleModel(list: GenerationModel[], preferred: string) {
  const capable = listImageUpscaleModels(list)
  const seedream = capable.find(item => isSeedreamModel(item.model))
  if (seedream)
    return seedream.model
  if (preferred && capable.some(item => item.model === preferred))
    return preferred
  return capable[0]?.model || pickImageEditModel(list, preferred, false)
}

/**
 * 图片高清面板上看到的那条模型。
 * 节点里存过、并且还在可用清单里，就用存的；否则用清单第一条。
 * 报价和提交必须跟这一条走：显示 Qwen、按空 id 计价会把按钮写成「未定价」。
 */
export function shownImageUpscaleModel(list: GenerationModel[], stored?: string | null) {
  const capable = listImageUpscaleModels(list)
  const id = String(stored || '').trim()
  if (id && capable.some(item => item.model === id))
    return id
  return capable[0]?.model || ''
}

// 新版千问的多模态型号不再要求名字带 VL，仍需区分早期纯文本型号。
const QWEN_VISION = /qwen(?:3\.[56]-(?:plus|flash)|3\.7-plus|3\.8-(?:max|flash|omni-flash|27b|2\.4t-a95b)|4-max)\b/i
const VISION_TEXT_MODEL = /gpt-4o|gpt-4\.1|gpt-5|^o[34]|gemini|claude|qwen.*vl|qvq|glm-4.*v|vision|llava|pixtral/i

export type TextInputModel = Pick<GenerationModel, 'type' | 'model' | 'abilities' | 'input_modalities'>

/** 网关明确声明的输入类型优先，缺失时才用平台配置、能力标签和旧型号规则。 */
export function isVisionTextModel(model: TextInputModel, preferred?: string | null) {
  if (model.type !== 'text')
    return false
  if (model.input_modalities?.length)
    return model.input_modalities.includes('image')
  if (model.model && model.model === preferred?.trim())
    return true
  if (/tts|audio|transcribe|realtime|embedding/i.test(model.model))
    return false
  return VISION_TEXT_MODEL.test(model.model) || QWEN_VISION.test(model.model)
    || !!model.abilities?.some(tag => /^(vision|image|image_input|input_image)$/i.test(tag))
}

/** 看图效果的偏好顺序：靠前的先用。运营在后台开通了更强的模型，前端不用改代码就会切过去 */
const VISION_PREFERENCE = [/gemini/i, /claude/i, /gpt-5|gpt-4\.1/i, /qwen.*vl|qvq|glm-4.*v/i]

function visionRank(model: string) {
  const index = VISION_PREFERENCE.findIndex(re => re.test(model))
  return index < 0 ? VISION_PREFERENCE.length : index
}

/**
 * 反推提示词 / 智能识别用的看图模型：后台指定的模型仍支持图片时优先使用；
 * 否则已定价的优先，同档按偏好顺序；找不到返回空串。
 */
export function pickVisionTextModel(list: GenerationModel[], preferred?: string | null) {
  const want = String(preferred || '').trim()
  const vision = list.filter(item => isVisionTextModel(item, want))
  if (want && vision.some(m => m.model === want))
    return want
  const priced = vision.filter(m => m.priced)
  const pool = priced.length ? priced : vision
  return [...pool].sort((a, b) => visionRank(a.model) - visionRank(b.model))[0]?.model ?? ''
}
