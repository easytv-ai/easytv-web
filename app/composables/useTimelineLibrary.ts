import { computed, inject, onScopeDispose, ref, watch, type Ref } from 'vue'
import { assetFilters, assetSourceTabs, defaultAssetSource, type AssetSourceTab } from '~/utils/asset-library'
import type { AssetType } from '~/types/creative'
import { useAssetBrowser } from './useAssetBrowser'
import { useAssetWorkspace } from './useAssetWorkspace'
import { useAssetPickerSelection } from './useAssetPickerSelection'

export function useTimelineLibrary(options: {
  active: Ref<boolean>
  type: Ref<AssetType | ''>
  query: Ref<string>
  aliases: (q: string) => string
  notify: (message: string, color: 'error') => void
}) {
  const { active, type, query } = options
  const { t } = useI18n()
  const { teamId } = useWorkspace()
  const currentProject = inject<Ref<number>>('assetPickerProjectId', ref(0))
  const project = ref(currentProject.value || -1)
  const source = ref<AssetSourceTab>(defaultAssetSource)
  const sources = computed(() => assetSourceTabs.map(tab => ({
    value: tab.source, label: t(tab.source === 'library' && teamId.value ? 'assets.library.team' : tab.label),
  })))
  const { check, changed } = useAssetWorkspace({
    pin: true,
    onVisible() { if (active.value) void reload() },
  })
  const { listing, assets, reload, clear } = useAssetBrowser({
    workspaceCurrent: check,
    filters: () => {
      const keyword = query.value.trim()
      return {
        ...assetFilters(source.value, type.value, keyword, project.value > 0 ? project.value : undefined),
        alias_ids: keyword ? options.aliases(keyword) || undefined : undefined,
      }
    },
    onError: message => options.notify(message || t('资产加载失败'), 'error'),
  })
  const selection = useAssetPickerSelection(() => false)
  const multiple = ref(false)
  function endSelection() {
    multiple.value = false
    selection.reset()
  }
  watch(currentProject, (id) => {
    project.value = id || -1
    endSelection()
  })
  watch([query, active, changed, source, project, type], ([keyword, visible, stale], [previous], onCleanup) => {
    if (!visible || stale) {
      clear()
      endSelection()
      return
    }
    if (keyword.trim() && previous !== keyword) {
      clear()
      const timer = setTimeout(reload, 250)
      onCleanup(() => clearTimeout(timer))
    }
    else void reload()
  }, { immediate: true })
  onScopeDispose(clear)
  const items = computed(() => assets.value.filter(item => ['image', 'video', 'audio'].includes(item.type)))
  return { currentProject, project, source, sources, check, changed, listing, items, reload, selection, multiple, endSelection }
}
