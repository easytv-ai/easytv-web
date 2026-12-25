type SkillChange =
  | { kind: 'favorite', id: number, favorited: boolean, stars: number }
  | { kind: 'save' | 'review' | 'remove', id: number }

/** 只共享变更标识，草稿与公开版本仍由各列表按权限取数。 */
export function useSkillChanges() {
  return useState<SkillChange | null>('studio-skill-change', () => null)
}
