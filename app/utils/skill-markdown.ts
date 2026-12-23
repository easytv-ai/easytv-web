/** 与 API ParseSkillMarkdown 同一套：YAML 头 + 正文。作者只维护这份 SKILL.md。 */

export type SkillMarkdownFields = {
  title: string
  description: string
  category: string
  guide: string
  scene: string
  howto: string
  output: string
  example: string
}

const empty: SkillMarkdownFields = {
  title: '',
  description: '',
  category: '',
  guide: '',
  scene: '',
  howto: '',
  output: '',
  example: '',
}

function yamlScalar(value: string) {
  const v = value.trim()
  if (!v)
    return ''
  if (/[:#\n"'\\]/.test(v) || /^\s|\s$/.test(value))
    return JSON.stringify(v)
  return v
}

function unquote(value: string) {
  const v = value.trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\'')))
    return v.slice(1, -1)
  return v
}

/** 编辑器里只展示手册正文。YAML 头属于名称 / 简介字段，不进 SKILL.md 编辑区。 */
export function stripSkillFrontmatter(raw: string): string {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()
  if (!text.startsWith('---'))
    return text
  let rest = text.slice(3)
  if (rest.startsWith('\n'))
    rest = rest.slice(1)
  const end = rest.indexOf('\n---')
  if (end < 0)
    return text
  return rest.slice(end + 4).trim()
}

/** 把字段拼成可编辑的 SKILL.md。例句 / 准备 / 产出不写进文件，保存时由模型从正文抽出。 */
export function composeSkillMarkdown(fields: Partial<SkillMarkdownFields>): string {
  const lines = [
    '---',
    `name: ${yamlScalar(fields.title || '')}`,
    `description: ${yamlScalar(fields.description || '')}`,
    `category: ${yamlScalar(fields.category || '')}`,
  ]
  if (fields.scene?.trim())
    lines.push(`scene: ${yamlScalar(fields.scene)}`)
  if (fields.howto?.trim())
    lines.push(`howto: ${yamlScalar(fields.howto)}`)
  if (fields.output?.trim())
    lines.push(`output: ${yamlScalar(fields.output)}`)
  lines.push('---', '')
  const guide = (fields.guide || '').replace(/^\uFEFF/, '').trim()
  return guide ? `${lines.join('\n')}${guide}\n` : `${lines.join('\n')}`
}

export function parseSkillMarkdown(raw: string): SkillMarkdownFields {
  const text = String(raw || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()
  const out = { ...empty }
  if (!text)
    return out
  let body = text
  if (text.startsWith('---')) {
    let rest = text.slice(3)
    if (rest.startsWith('\n'))
      rest = rest.slice(1)
    const end = rest.indexOf('\n---')
    if (end >= 0) {
      const fm = rest.slice(0, end)
      body = rest.slice(end + 4).trim()
      for (const line of fm.split('\n')) {
        const cut = line.trim()
        const i = cut.indexOf(':')
        if (i <= 0)
          continue
        const key = cut.slice(0, i).trim().toLowerCase()
        const val = unquote(cut.slice(i + 1))
        if (key === 'name' || key === 'title') {
          if (!out.title)
            out.title = val
        }
        else if (key === 'description')
          out.description = val
        else if (key === 'category')
          out.category = val
        else if (key === 'example')
          out.example = val
        else if (key === 'scene')
          out.scene = val
        else if (key === 'howto')
          out.howto = val
        else if (key === 'output')
          out.output = val
      }
    }
  }
  if (!out.title) {
    const nl = body.indexOf('\n')
    const line = (nl < 0 ? body : body.slice(0, nl)).trim()
    if (line.startsWith('#')) {
      out.title = line.replace(/^#+\s*/, '').trim()
      body = (nl < 0 ? '' : body.slice(nl + 1)).trim()
    }
  }
  out.guide = body.trim()
  return fillSkillFacing(out)
}

const sceneHeadings = ['使用场景', '什么时候用', '何时使用', '适用场景', '适用']
const howtoHeadings = ['如何使用', '需要什么输入', '输入', '准备', '怎么用']
const outputHeadings = ['输出结果', '输出内容', '产出什么', '产出', '交付']

function clipFacing(value: string, max: number) {
  const text = value.trim().replace(/[；;，,。.]+$/u, '')
  if (!text || max <= 0)
    return ''
  return [...text].length <= max ? text : [...text].slice(0, max).join('')
}

function headingTitle(line: string) {
  const raw = line.trim()
  if (!raw.startsWith('#'))
    return ''
  return raw.replace(/^#+\s*/, '').split('（')[0]?.trim() ?? ''
}

function headingBody(guide: string, names: string[]) {
  const lines = guide.replace(/\r\n/g, '\n').split('\n')
  const want = new Set(names)
  let take = false
  const chunks: string[] = []
  for (const line of lines) {
    const title = headingTitle(line)
    if (title) {
      if (take)
        break
      take = want.has(title)
      continue
    }
    const text = line.trim()
    if (take && text) {
      chunks.push(text)
      if ([...chunks.join(' ')].length >= 160)
        break
    }
  }
  return clipFacing(chunks.join(' '), 200)
}

const HOWTO_FALLBACK = '用一句话说明你要做什么；有参考图、参考视频或商品时一并提供。'
const OUTPUT_FALLBACKS = [
  '按技能流程交付的脚本、分镜或画面提示词。',
  '可拍摄的分镜表（镜号、景别、画面、时长），必要时附画面提示词。',
  '可直接生成的海报画面提示词和构图说明。',
  '分集或单条成片方案：画面、台词和时长。',
] as const

function genericScene(title: string) {
  return `需要「${title}」这类成片或中间稿时`
}

/** 编辑器不要把这些中文兜底句写进表单，否则外语界面会当成已填内容。 */
export function isGenericSkillHowto(text: string) {
  return clipFacing(text, 500) === clipFacing(HOWTO_FALLBACK, 500)
}

export function isGenericSkillOutput(text: string) {
  const clipped = clipFacing(text, 500)
  return (OUTPUT_FALLBACKS as readonly string[]).some(item => clipped === clipFacing(item, 500))
}

export function isGenericSkillScene(text: string, title = '') {
  const name = title.trim()
  return Boolean(name) && clipFacing(text, 200) === clipFacing(genericScene(name), 200)
}

/** 手册 YAML 没写使用场景 / 如何使用 / 输出结果时，从正文标题和简介补上。 */
export function fillSkillFacing(fields: SkillMarkdownFields): SkillMarkdownFields {
  const guide = fields.guide || ''
  const blob = `${fields.title} ${guide}`
  const scene = fields.scene.trim() || headingBody(guide, sceneHeadings) || fields.description.trim() || (fields.title.trim() ? genericScene(fields.title.trim()) : '')
  const howto = fields.howto.trim() || headingBody(guide, howtoHeadings) || HOWTO_FALLBACK
  let output = fields.output.trim() || headingBody(guide, outputHeadings)
  if (!output) {
    if (/分镜/.test(blob))
      output = OUTPUT_FALLBACKS[1]
    else if (/海报/.test(blob))
      output = OUTPUT_FALLBACKS[2]
    else if (/成片|短剧|短视频/.test(blob))
      output = OUTPUT_FALLBACKS[3]
    else
      output = OUTPUT_FALLBACKS[0]
  }
  return {
    ...fields,
    scene: clipFacing(scene, 200),
    howto: clipFacing(howto, 500),
    output: clipFacing(output, 500),
  }
}

export function patchSkillFrontmatter(raw: string, patch: Partial<Pick<SkillMarkdownFields, 'title' | 'description' | 'category' | 'scene' | 'howto' | 'output'>>): string {
  const current = parseSkillMarkdown(raw)
  return composeSkillMarkdown({
    ...current,
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
  })
}

export type SkillFlowStep = {
  title: string
  body: string
}

/** 把手册拆成步骤卡片：优先按标题，其次按编号列表。 */
export function skillFlowSteps(markdown: string): SkillFlowStep[] {
  const draft = parseSkillMarkdown(markdown)
  const guide = draft.guide.replace(/\r\n/g, '\n').trim()
  if (!guide)
    return []
  const headed = splitFlowByHeadings(guide)
  if (headed.length >= 2)
    return headed
  const numbered = splitFlowByNumbers(guide)
  if (numbered.length >= 2)
    return numbered
  if (headed.length)
    return headed
  return [{ title: draft.title || '', body: guide }]
}

function splitFlowByHeadings(guide: string): SkillFlowStep[] {
  const steps: SkillFlowStep[] = []
  let title = ''
  let body: string[] = []
  const flush = () => {
    const text = body.join('\n').trim()
    if (!title && !text)
      return
    steps.push({
      title: title || text.split('\n')[0]!.slice(0, 48),
      body: title ? text : (text.includes('\n') ? text.slice(text.indexOf('\n') + 1).trim() : ''),
    })
    title = ''
    body = []
  }
  for (const line of guide.split('\n')) {
    const heading = /^(#{1,3})\s+(.+)$/.exec(line)
    if (heading) {
      if (title || body.length)
        flush()
      title = heading[2]?.trim() ?? ''
      continue
    }
    body.push(line)
  }
  if (title || body.length)
    flush()
  return steps
}

function splitFlowByNumbers(guide: string): SkillFlowStep[] {
  const chunks = guide.split(/\n(?=\d+\.\s)/)
  if (chunks.length < 2)
    return []
  return chunks.map((chunk, index) => {
    const text = chunk.replace(/^\d+\.\s+/, '').trim()
    const cut = text.indexOf('\n')
    const title = (cut < 0 ? text : text.slice(0, cut)).trim()
    const body = cut < 0 ? '' : text.slice(cut + 1).trim()
    return { title: title || String(index + 1), body }
  }).filter(step => step.title)
}
