/** 与 API ParseSkillMarkdown 同一套：YAML 头 + 正文。作者只维护这份 SKILL.md。 */

export type SkillMarkdownFields = {
  title: string
  description: string
  category: string
  guide: string
  howto: string
  output: string
  example: string
}

const empty: SkillMarkdownFields = {
  title: '',
  description: '',
  category: '',
  guide: '',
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

/** 把字段拼成可编辑的 SKILL.md。例句 / 准备 / 产出不写进文件，保存时由模型从正文抽出。 */
export function composeSkillMarkdown(fields: Partial<SkillMarkdownFields>): string {
  const lines = [
    '---',
    `name: ${yamlScalar(fields.title || '')}`,
    `description: ${yamlScalar(fields.description || '')}`,
    `category: ${yamlScalar(fields.category || '')}`,
    '---',
    '',
  ]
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
  return out
}

export function patchSkillFrontmatter(raw: string, patch: Partial<Pick<SkillMarkdownFields, 'title' | 'description' | 'category'>>): string {
  const current = parseSkillMarkdown(raw)
  return composeSkillMarkdown({
    ...current,
    ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
  })
}
