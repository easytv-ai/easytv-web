import type { InjectionKey, Ref } from 'vue'

/**
 * 画布节点组件（CanvasNode / CanvasGroupNode）通知工作区「数据变了」。
 *
 * 节点是 vue-flow 渲染的，拿不到工作区的 emit；工作区 provide 这组回调：
 * - change：只通知父页触发自动保存，不压撤销历史（打字这类高频改动用）；
 * - commit：一次完整操作结束（比如拖完尺寸），压一条撤销历史并通知保存。
 */
export type CanvasChangeNotifier = {
  change: () => void
  commit: () => void
}

export const CANVAS_REMAKE_KEY: InjectionKey<{
  preview: (key: string) => string
  relink: (id: string) => void
  analyzing: Readonly<Ref<string>>
  open: (id: string) => void
}> = Symbol('canvas-remake')

export const CANVAS_CHANGE_KEY: InjectionKey<CanvasChangeNotifier> = Symbol('canvas-change')

/** 工作区点「重命名」或刚成组时，把要改名的节点 id 写到这里，对应卡片自己打开输入框 */
export const CANVAS_RENAME_KEY: InjectionKey<Ref<string>> = Symbol('canvas-rename')
