<script setup lang="ts">
import contentApi, { type Notice } from '~/api/content'
import notificationApi from '~/api/notification'
import type { Notification } from '~/types/creative'
import { resolveSettingsTab } from '~/composables/useSettingsModal'
import { pathWithoutLocale } from '~/utils/app-path'

const { t } = useI18n()
const toast = useToast()
const { openSettings } = useSettingsModal()
const { inboxOpen, closeInbox, unreadCount, markRead, markAllRead } = useStudioInbox()
const { isLoggedIn } = useAuth()
const { teamId, teams, loadTeams, switchTo } = useWorkspace()
const { confirm } = useConfirm()
const localePath = useLocalePath()
const tab = ref<'mine' | 'notice'>('mine')
const expanded = ref<number | null>(null)
const markingAll = ref(false)
const PAGE_SIZE = 20

const notices = reactive(useStudioPaged<Notice>({
  pageSize: PAGE_SIZE,
  async fetch(page, pageSize) {
    const res = await contentApi.notices({ page, page_size: pageSize })
    return res?.success ? res.data : null
  },
}))

const notifications = reactive(useStudioPaged<Notification>({
  pageSize: PAGE_SIZE,
  async fetch(page, pageSize) {
    if (!isLoggedIn.value)
      return { items: [], total: 0 }
    const res = await notificationApi.list({ page, page_size: pageSize })
    if (!res?.success || !res.data)
      return null
    if (page === 1)
      unreadCount.value = Number(res.data.unread_count) || 0
    return res.data
  },
}))

const active = computed(() => tab.value === 'mine' ? notifications : notices)
const hasUnread = computed(() => unreadCount.value > 0 || notifications.items.some(n => !n.read_at))

const types = {
  work: { icon: 'i-lucide-clapperboard', label: '作品' },
  task: { icon: 'i-lucide-sparkles', label: '生成' },
  comment: { icon: 'i-lucide-message-circle', label: '评论' },
  like: { icon: 'i-lucide-heart', label: '喜欢' },
  system: { icon: 'i-lucide-bell', label: '系统' },
  activity: { icon: 'i-lucide-megaphone', label: '活动' },
}

function fmtTime(ts: number) {
  if (!ts)
    return ''
  const diff = Math.floor(Date.now() / 1000) - ts
  if (diff < 60)
    return t('刚刚')
  if (diff < 3600)
    return t('{n} 分钟前', { n: Math.floor(diff / 60) })
  if (diff < 86400)
    return t('{n} 小时前', { n: Math.floor(diff / 3600) })
  if (diff < 86400 * 7)
    return t('{n} 天前', { n: Math.floor(diff / 86400) })
  const d = new Date(ts * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function stampRead(n: Notification) {
  if (n.read_at)
    return false
  n.read_at = Math.floor(Date.now() / 1000)
  return true
}

function notifyMarkFailed() {
  toast.add({ title: t('inbox.markFailed'), color: 'error', close: false, progress: false, orientation: 'horizontal' })
}

async function onMarkRead(n: Notification) {
  if (!stampRead(n))
    return
  if (await markRead([n.id]))
    return
  n.read_at = 0
  notifyMarkFailed()
}

async function onMarkAllRead() {
  if (markingAll.value || !hasUnread.value)
    return
  markingAll.value = true
  const stamped = notifications.items.filter(stampRead)
  const ok = await markAllRead()
  markingAll.value = false
  if (!ok) {
    for (const n of stamped)
      n.read_at = 0
    notifyMarkFailed()
  }
}

async function onItemClick(item: Notification | Notice) {
  if ('read_at' in item) {
    void onMarkRead(item)
    if (item.link) {
      closeInbox()
      // 设置链接直接打开对应设置，不离开当前页。
      const url = new URL(item.link, 'http://local')
      if (url.pathname === '/assets' && url.searchParams.get('retention') === 'expiring' && url.searchParams.has('team_id')) {
        const target = Number(url.searchParams.get('team_id'))
        if (!Number.isSafeInteger(target) || target < 0) return
        if (target !== teamId.value) {
          if (target) await loadTeams(true)
          const name = target ? teams.value.find(team => team.id === target)?.name : t('个人空间')
          if (!name) {
            toast.add({ title: t('assets.lifecycle.spaceUnavailable'), color: 'error' })
            return
          }
          if (await confirm(t('assets.lifecycle.switchSpace', { name })))
            switchTo(target, url.pathname + url.search)
          return
        }
      }
      if (pathWithoutLocale(url.pathname) === '/settings')
        openSettings(resolveSettingsTab(url.searchParams.get('tab')))
      else
        void navigateTo(localePath(item.link))
      return
    }
  }
  expanded.value = expanded.value === item.id ? null : item.id
}

function gotoNotifyPrefs() {
  closeInbox()
  openSettings('notify')
}

watch(tab, () => { expanded.value = null })
watch(inboxOpen, (open) => {
  if (!open)
    return
  tab.value = 'mine'
  expanded.value = null
  void notifications.reload()
  void notices.reload()
})
</script>

<template>
  <USlideover
    v-model:open="inboxOpen"
    :title="t('消息中心')"
    :description="t('作品审核、生成任务与系统公告')"
    :ui="{ overlay: 'inbox-overlay', content: 'inbox-drawer divide-y-0' }"
  >
    <template #content>
      <header class="inbox-head">
        <h2>{{ t('消息中心') }}</h2>
        <button
          v-if="tab === 'mine' && (hasUnread || markingAll)"
          type="button"
          class="inbox-action inbox-action--all"
          :disabled="markingAll || notifications.loading || notifications.loadingMore"
          :aria-label="t('inbox.markAll')"
          :title="t('inbox.markAll')"
          @click="onMarkAllRead"
        >
          <UIcon name="i-lucide-check-check" class="size-4" />
          <span class="inbox-action__label">{{ t('inbox.markAll') }}</span>
        </button>
        <button type="button" class="inbox-action" :aria-label="t('通知偏好')" :title="t('通知偏好')" @click="gotoNotifyPrefs">
          <UIcon name="i-lucide-settings-2" class="size-[18px]" />
        </button>
        <button type="button" class="inbox-action" :aria-label="t('关闭')" @click="closeInbox">
          <UIcon name="i-lucide-x" class="size-5" />
        </button>
      </header>

      <div class="inbox-tabs" role="group" :aria-label="t('消息中心')">
        <button type="button" :aria-pressed="tab === 'mine'" @click="tab = 'mine'">
          {{ t('我的消息') }}
          <b v-if="unreadCount" class="inbox-tabs__unread">{{ unreadCount > 99 ? '99+' : unreadCount }}</b>
        </button>
        <button type="button" :aria-pressed="tab === 'notice'" @click="tab = 'notice'">
          {{ t('公告') }}
          <b v-if="notices.total">{{ notices.total }}</b>
        </button>
      </div>

      <div :key="tab" class="inbox-panel__body">
        <StudioPaging
          root=".inbox-panel__body"
          grid-class="notice-list"
          hide-end
          :loading="active.busy"
          :error="active.failed"
          :loading-more="active.loadingMore"
          :has-more="active.hasMore && !markingAll"
          :count="active.items.length"
          :load-more="active.loadMore"
        >
          <template #skeleton>
            <div v-for="n in 5" :key="n" class="notice-item">
              <USkeleton class="size-10 rounded-xl" />
              <div class="flex-1">
                <USkeleton class="h-3 w-1/4" />
                <USkeleton class="mt-2 h-4 w-3/5" />
                <USkeleton class="mt-2 h-3 w-4/5" />
              </div>
            </div>
          </template>
          <template #error>
            <div class="inbox-state" role="alert">
              <UIcon name="i-lucide-cloud-off" class="size-7" />
              <strong>{{ t('加载失败，请稍后重试') }}</strong>
              <button type="button" class="inbox-action" :disabled="active.loading" @click="active.reload()">
                <UIcon name="i-lucide-refresh-cw" class="size-4" />
                {{ t('重试') }}
              </button>
            </div>
          </template>
          <template #empty>
            <div class="inbox-state" role="status">
              <span class="inbox-state__icon">
                <UIcon :name="tab === 'mine' ? 'i-lucide-inbox' : 'i-lucide-megaphone'" class="size-7" />
              </span>
              <strong>{{ tab === 'mine' ? t('暂无消息') : t('暂无公告') }}</strong>
              <p>{{ tab === 'mine' ? t('作品审核结果、生成任务异常会在这里通知你。') : t('有新公告时会在这里通知你。') }}</p>
            </div>
          </template>

          <ul class="notice-list">
            <li
              v-for="item in active.items"
              :key="item.id"
              class="notice-item"
              :class="{ 'is-unread': 'read_at' in item && !item.read_at, 'is-open': expanded === item.id }"
            >
              <span class="notice-item__icon" :class="`is-${item.type}`">
                <UIcon :name="(types[item.type] || types.system).icon" class="size-[19px]" />
              </span>
              <div class="notice-item__main">
                <button
                  type="button"
                  class="notice-item__title"
                  :aria-expanded="'link' in item && item.link ? undefined : expanded === item.id"
                  :title="'link' in item && item.link ? t('前往查看') : undefined"
                  @click="onItemClick(item)"
                >
                  <strong>{{ item.title }}</strong>
                  <template v-if="'link' in item && item.link">
                    <span class="sr-only">{{ t('前往查看') }}</span>
                    <UIcon name="i-lucide-arrow-up-right" class="size-4" />
                  </template>
                  <UIcon v-else name="i-lucide-chevron-down" class="notice-item__chevron size-4" />
                </button>
                <p v-if="item.content" class="notice-item__body">{{ item.content }}</p>
                <div class="notice-item__meta">
                  <span v-if="'pinned' in item && item.pinned" class="notice-item__pin">
                    <UIcon name="i-lucide-pin" class="size-3" />{{ t('置顶') }}
                  </span>
                  {{ t((types[item.type] || types.system).label) }}
                  <time>{{ fmtTime(('published_at' in item && item.published_at) || item.created_at) }}</time>
                </div>
              </div>
              <button
                v-if="'read_at' in item && !item.read_at"
                type="button"
                class="notice-item__mark"
                :aria-label="t('inbox.markOne')"
                :title="t('inbox.markOne')"
                @click="onMarkRead(item)"
              >
                <UIcon name="i-lucide-check" class="size-4" />
              </button>
            </li>
          </ul>
        </StudioPaging>
      </div>
    </template>
  </USlideover>
</template>
