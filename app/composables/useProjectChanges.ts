import type { Project } from '~/types/creative'

type ProjectChange =
  | { kind: 'rename', id: number, name: string }
  | { kind: 'trash' | 'move', id: number }
  | { kind: 'refresh' }

/** 各入口先同步已确认的修改，再按各自的搜索、排序和分页重新取数。 */
export function useProjectChanges() {
  const change = useState<ProjectChange | null>('studio-project-change', () => null)
  const comments = useState<{ id: number, delta: number } | null>('studio-project-comments', () => null)

  function announce(event: ProjectChange) {
    change.value = event
  }

  function syncRows(rows: Readonly<Ref<Project[]>>, remove: (id: number) => void) {
    watch(change, (event) => {
      if (!event || event.kind === 'refresh') return
      if (event.kind === 'rename') {
        const row = rows.value.find(item => item.id === event.id)
        if (row) row.name = event.name
      }
      else {
        remove(event.id)
      }
    }, { flush: 'sync' })
    watch(comments, (event) => {
      if (!event) return
      const row = rows.value.find(item => item.id === event.id)
      if (row) row.open_comments = Math.max(0, (row.open_comments || 0) + event.delta)
    }, { flush: 'sync' })
  }

  return { change, announce, syncRows, comments }
}
