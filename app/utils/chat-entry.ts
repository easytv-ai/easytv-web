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

function entryKey(id: string) {
  return `${CHAT_ENTRY_KEY}:${id}`
}

function parseEntry(raw: string | null): ChatEntryDraft | null {
  if (!raw)
    return null
  const data = JSON.parse(raw) as ChatEntryDraft
  if (!data || typeof data.prompt !== 'string')
    return null
  return data
}

/** 同一标签页里交给画布（对话创作）。新窗口读不到 sessionStorage。 */
export function writeChatEntry(draft: ChatEntryDraft) {
  try {
    sessionStorage.setItem(CHAT_ENTRY_KEY, JSON.stringify(draft))
  }
  catch {
    // 私密模式写不进去时，画布侧读不到就只打开空白对话
  }
}

/** 新窗口里的新画布：localStorage 两边都能读到，用一次性 id 避免互相盖掉。 */
export function stashChatEntry(draft: ChatEntryDraft): string {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`
  localStorage.setItem(entryKey(id), JSON.stringify(draft))
  return id
}

export function dropChatEntry(id: string) {
  if (!id)
    return
  try {
    localStorage.removeItem(entryKey(id))
  }
  catch {}
}

export function takeChatEntry(id = ''): ChatEntryDraft | null {
  try {
    if (id) {
      const key = entryKey(id)
      const draft = parseEntry(localStorage.getItem(key))
      localStorage.removeItem(key)
      return draft
    }
    const draft = parseEntry(sessionStorage.getItem(CHAT_ENTRY_KEY))
    sessionStorage.removeItem(CHAT_ENTRY_KEY)
    return draft
  }
  catch {
    return null
  }
}
