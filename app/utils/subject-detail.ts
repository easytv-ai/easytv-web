import type { Subject, SubjectBody, SubjectKind, SubjectLook, SubjectRef } from '~/types/creative'

function copyRefs(refs?: SubjectRef[]) {
  return (refs ?? []).map(({ asset_id, url, label }) => ({ asset_id, url, label: label ?? '' }))
}

/** 造型 0 对应主体本身，其余造型和参考图均与原记录隔离。 */
export function subjectDraft(source: Partial<Subject>, kind: SubjectKind) {
  const refs = copyRefs(source.refs)
  if (!refs.length && source.cover_asset_id && source.cover_url)
    refs.push({ asset_id: source.cover_asset_id, url: source.cover_url, label: '' })
  const looks: SubjectLook[] = [
    { name: '', look: source.look ?? '', refs },
    ...(source.looks ?? []).map(row => ({ name: row.name, look: row.look ?? '', refs: copyRefs(row.refs) })),
  ]
  return {
    kind: source.kind ?? kind,
    name: source.name ?? '',
    prompt: source.prompt ?? '',
    folder: source.folder ?? '',
    tags: (source.tags ?? []).join(', '),
    voice: { id: source.voice_asset_id ?? 0, url: source.voice_url ?? '' },
    looks,
  }
}

export function subjectPayload(draft: ReturnType<typeof subjectDraft>): SubjectBody {
  const [base, ...looks] = draft.looks
  const tags = draft.tags.split(/[,，、]/u).map(tag => tag.trim()).filter(Boolean)
  return {
    kind: draft.kind,
    name: draft.name.trim(),
    prompt: draft.prompt.trim(),
    folder: draft.folder.trim(),
    tags: [...new Set(tags)],
    voice_asset_id: draft.kind === 'character' ? draft.voice.id : 0,
    cover_asset_id: base!.refs[0]?.asset_id ?? 0,
    refs: base!.refs,
    look: base!.look.trim(),
    looks: looks.map(row => ({ name: row.name.trim(), look: row.look.trim(), refs: row.refs })),
  }
}

/** 旧快照可能没有归档、造型或音色字段。缺失时保留当前值，显式清空时照常恢复。 */
export function restoredSubject(version: Subject, current: Subject): SubjectBody {
  // 旧表补列时文件夹和音色有数据库默认值，需通过新增的 JSON 数组判断。
  const legacy = version.tags == null && version.looks == null
  const source = {
    ...version,
    folder: legacy ? current.folder : version.folder ?? current.folder,
    tags: version.tags ?? current.tags,
    looks: version.looks ?? current.looks,
    voice_asset_id: legacy ? current.voice_asset_id : version.voice_asset_id ?? current.voice_asset_id,
  }
  return subjectPayload(subjectDraft(source, current.kind))
}
