/** Agent 页把一次对话交给画布侧边栏：先记下草稿，进画布后再按画布自己的发送走一遍 */
export const CHAT_ENTRY_KEY = 'easytv-chat-entry'

export type ChatEntryAttachment = {
  key: string
  kind: 'image' | 'video' | 'audio'
  name: string
  assetId?: number
  url?: string
  /** 原文件地址：视频 / 音频预览用，缩略图仍走 url */
  src?: string
}

export type ChatEntrySkill = {
  id: number
  title: string
  slug: string
  cover: string
  description: string
  hasGuide: boolean
  prompt?: string
}

export type ChatEntryDraft = {
  prompt: string
  skill: ChatEntrySkill | null
  agentAuto: boolean
  model: string
  styleId?: number
  styleName: string
  stylePrompt: string
  styleCover?: string
  attachments: ChatEntryAttachment[]
  /** 首页「对话创作」：Agent / 只出视频 / 只出图片 */
  createMode?: 'agent' | 'video' | 'image'
  /** 快速取更省的模型，质量取画质更好的，手动沿用用户选的模型 */
  createPace?: 'fast' | 'quality' | 'manual'
  createRatio?: 'auto' | '16:9' | '4:3' | '1:1' | '3:4' | '9:16' | '21:9'
}

export function writeChatEntry(draft: ChatEntryDraft) {
  try {
    sessionStorage.setItem(CHAT_ENTRY_KEY, JSON.stringify(draft))
  }
  catch {
    // 私密模式写不进去时，画布侧读不到就只打开空白对话
  }
}

export function takeChatEntry(): ChatEntryDraft | null {
  try {
    const raw = sessionStorage.getItem(CHAT_ENTRY_KEY)
    sessionStorage.removeItem(CHAT_ENTRY_KEY)
    if (!raw)
      return null
    const data = JSON.parse(raw) as ChatEntryDraft
    if (!data || typeof data.prompt !== 'string')
      return null
    return data
  }
  catch {
    return null
  }
}
