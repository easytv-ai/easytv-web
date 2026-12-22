export type SkillExampleAsset = {
  id?: number
  asset_id?: number
  url?: string
  name?: string
}

export type SkillExampleSlot = {
  start: number
  end: number
  innerStart: number
  innerEnd: number
  inner: string
  display: string
  blank: boolean
  name: string
  value: string
}

const SLOT_RE = /\{\{([^{}]*)\}\}|\[\[([^[\]]*?)(?::([^[\]]*))?\]\]/g

function isBlankInner(inner: string) {
  const text = inner.trim()
  return !text || text === '空' || text === 'blank'
}

/** 例句里的 [[槽:默认值]] / {{空位}}。Tab 和色块都靠这份范围。 */
export function parseSkillExample(text: string): SkillExampleSlot[] {
  const slots: SkillExampleSlot[] = []
  const re = new RegExp(SLOT_RE.source, 'g')
  let match: RegExpExecArray | null
  while ((match = re.exec(text))) {
    const start = match.index
    const end = start + match[0].length
    let innerStart = start + 2
    let innerEnd = end - 2
    let inner = ''
    let name = ''
    if (match[1] != null) {
      inner = match[1]
      name = inner.trim()
    }
    else if (match[3] != null) {
      name = (match[2] || '').trim()
      inner = match[3]
      innerStart = start + 2 + (match[2]?.length || 0) + 1
      innerEnd = innerStart + inner.length
    }
    else {
      inner = match[2] || ''
      name = inner.trim()
    }
    const blank = isBlankInner(inner)
    slots.push({
      start,
      end,
      innerStart,
      innerEnd,
      inner,
      display: blank ? '' : inner,
      blank,
      name,
      value: inner,
    })
  }
  return slots
}

export const parseSkillExampleSlots = parseSkillExample
export const skillExampleSlots = parseSkillExample

export function unwrapSkillExample(text: string): string {
  return text.replace(SLOT_RE, (_raw, brace: string | undefined, name: string | undefined, def: string | undefined) => {
    const inner = brace != null ? brace : (def != null ? def : name || '')
    return isBlankInner(inner) ? '' : inner
  })
}

export const unwrapSkillExampleSlots = unwrapSkillExample

export function nextSkillSlot(text: string, caret: number): SkillExampleSlot | null {
  const slots = parseSkillExample(text)
  if (!slots.length)
    return null
  return slots.find(slot => slot.innerStart > caret) || slots[0]!
}

export const nextSkillExampleSlot = nextSkillSlot

export function slotAtCaret(text: string, caret: number): SkillExampleSlot | null {
  return parseSkillExample(text).find(slot => caret >= slot.start && caret <= slot.end) || null
}

/** 点试一试时写进输入框：用户口吻例句原样预填，保留 [[槽:默认]] 给 Tab。不把 guide 塞进来。 */
export function fillSkillExample(example?: string | null): string {
  return String(example || '').trim()
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 输入框背后那层色块。和 textarea 同样换行。 */
export function skillExampleMirror(text: string): string {
  if (!text)
    return ''
  const slots = parseSkillExample(text)
  if (!slots.length)
    return escapeHtml(text)
  let html = ''
  let cursor = 0
  for (const slot of slots) {
    html += escapeHtml(text.slice(cursor, slot.start))
    html += `<mark class="canvas-chat__slot${slot.blank ? ' is-blank' : ''}">${escapeHtml(text.slice(slot.start, slot.end))}</mark>`
    cursor = slot.end
  }
  html += escapeHtml(text.slice(cursor))
  return html
}

function exampleAssetId(row: SkillExampleAsset & { id?: number }) {
  return Number(row.id) || Number(row.asset_id) || 0
}

export function skillExampleAssets(raw: unknown): SkillExampleAsset[] {
  if (!Array.isArray(raw))
    return []
  const out: SkillExampleAsset[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object')
      continue
    const row = item as SkillExampleAsset
    const url = String(row.url || '').trim()
    const id = exampleAssetId(row)
    if (!url && !id)
      continue
    out.push({
      id: id || undefined,
      asset_id: id || undefined,
      url,
      name: String(row.name || '').trim(),
    })
  }
  return out
}
