import type { Work } from '~/types/creative'

export type WorkVisibility = 'video' | 'process' | 'clone'

/** 历史作品开放做同款时，观众实际也能看制作过程。 */
export function workVisibility(work: Pick<Work, 'show_process' | 'open_source'> & { canvas_id?: number }): WorkVisibility {
  if (work.open_source === 1)
    return 'clone'
  return work.show_process && work.canvas_id !== 0 ? 'process' : 'video'
}

/** 旧作重新上架时，原画布在下架期间可能已经修改。 */
export function needsLegacyPublishConfirmation(work: Pick<Work, 'snapshot_id' | 'show_process' | 'open_source' | 'canvas_id' | 'source_canvas_id' | 'status'>) {
  return work.status !== 1 && !work.snapshot_id
    && (!!work.show_process && !!work.canvas_id || work.open_source === 1 && !!work.source_canvas_id)
}

export function workVisibilityFields(mode: WorkVisibility, canvasId?: number, sourceCanvasId?: number) {
  const source = sourceCanvasId || canvasId
  const clone = !!source && mode === 'clone'
  return {
    show_process: clone || (!!canvasId && mode === 'process'),
    open_source: clone ? 1 as const : 0 as const,
    ...(clone ? { source_canvas_id: source } : {}),
  }
}
