<script setup lang="ts">
import { useStudioNavigation } from '~/composables/useStudioNavigation'
/**
 * 探索和资产页面的一级标签。
 * 各页面仍是独立路由，方便分享与刷新；同一页用 source 区分的标签走查询参数。
 */
interface SectionTab { to: string, label: string, auth?: boolean, source?: 'all' | 'library' | 'generated' | 'upload' | 'favorites' | 'styles' | 'mine' }

defineProps<{
  items: readonly SectionTab[]
  /** 读屏用的组名 */
  label: string
  /** 当前页用本地标签（如回收站）占住选中态时，路由标签不再高亮 */
  quiet?: boolean
}>()

const emit = defineEmits<{
  select: [item: SectionTab]
}>()

const { t } = useI18n()
const localePath = useLocalePath()
const { displayRoute, navigate: navigateWithFeedback } = useStudioNavigation()
const { requireLogin } = useRequireLogin()

const nav = ref<HTMLElement>()
function revealActiveTab() {
  const el = nav.value
  if (!el || el.scrollWidth <= el.clientWidth) return
  const current = el.querySelector<HTMLElement>('[aria-current="page"]')
  if (!current) return
  const bounds = el.getBoundingClientRect()
  const tab = current.getBoundingClientRect()
  if (tab.right > bounds.right) el.scrollLeft += tab.right - bounds.right + 12
  else if (tab.left < bounds.left) el.scrollLeft -= bounds.left - tab.left + 12
}
onMounted(revealActiveTab)
onActivated(revealActiveTab)
watch(displayRoute, revealActiveTab, { flush: 'post' })

function isOn(item: SectionTab) {
  const route = displayRoute.value
  const resolved = localePath(item.to)
  const pathOn = route.path === resolved || route.path.startsWith(`${resolved}/`)
  if (!pathOn)
    return false
  const current = String(route.query.source ?? '')
  if (item.to === '/assets' && item.source === 'library')
    return route.query.source === undefined || current === 'library'
  if (item.to === '/assets' && item.source === 'all')
    return route.query.source !== undefined && !['library', 'generated', 'upload', 'favorites', 'styles'].includes(current)
  if (item.source === 'all')
    return !['generated', 'upload', 'favorites', 'styles', 'mine'].includes(current)
  if (item.source)
    return current === item.source
  return true
}

function tabTo(item: SectionTab) {
  if (item.source && item.source !== (item.to === '/assets' ? 'library' : 'all'))
    return localePath({ path: item.to, query: { source: item.source } })
  return localePath(item.to)
}

function gotoTab(event: MouseEvent, item: SectionTab, navigate: (event?: MouseEvent) => unknown) {
  if (item.auth && !requireLogin(tabTo(item))) {
    event.preventDefault()
    return
  }
  emit('select', item)
  void navigateWithFeedback(event, tabTo(item), navigate)
}
</script>

<template>
  <nav ref="nav" class="section-tabs section-tabs--primary" :aria-label="label">
    <NuxtLink
      v-for="item in items"
      :key="`${item.to}-${item.source ?? ''}`"
      v-slot="{ href, navigate }"
      :to="tabTo(item)"
      prefetch
      custom
    >
      <a
        :href="href"
        class="section-tabs__item"
        :class="{ 'is-on': !quiet && isOn(item) }"
        :aria-current="!quiet && isOn(item) ? 'page' : undefined"
        @click="gotoTab($event, item, navigate)"
      >
        {{ t(item.label) }}
      </a>
    </NuxtLink>
    <slot />
  </nav>
</template>
