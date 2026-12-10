<script setup lang="ts">
/**
 * 登录 / 支付等弹窗里看协议。铺满全屏，样式跟独立协议页一样，关掉还停在原来的弹窗。
 */
import { buildLegalDocuments } from '~/content/legal/zh'
import LegalArticle from '~/components/legal/LegalArticle.vue'

type LegalDocKind = 'terms' | 'privacy' | 'ai-guidelines'

const kind = defineModel<LegalDocKind | null>({ default: null })
const { t } = useI18n()
const config = useRuntimeConfig()

const docs = computed(() => buildLegalDocuments(
  String(config.public.contactEmail || ''),
  String(config.public.siteName || 'EasyTV'),
))

const document = computed(() => {
  if (kind.value === 'privacy')
    return docs.value.privacyDocument
  if (kind.value === 'ai-guidelines')
    return docs.value.aiGuidelinesDocument
  return docs.value.termsDocument
})

const open = computed(() => !!kind.value)

function close() {
  kind.value = null
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value)
    return
  const target = event.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable))
    return
  event.preventDefault()
  event.stopPropagation()
  close()
}

watch(open, (on) => {
  if (!import.meta.client)
    return
  if (on)
    window.addEventListener('keydown', onKeydown, true)
  else
    window.removeEventListener('keydown', onKeydown, true)
})

onUnmounted(() => {
  if (import.meta.client)
    window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="ea-simple-shell ea-legal-shell legal-doc-overlay flex min-h-screen flex-col"
      role="dialog"
      aria-modal="true"
      :aria-label="document.title"
    >
      <header class="ea-header ea-simple-shell__header shrink-0">
        <div class="flex h-16 w-full items-center justify-between px-6">
          <button
            type="button"
            class="legal-doc-overlay__logo flex shrink-0 items-center gap-2.5"
            :aria-label="t('关闭')"
            @click="close"
          >
            <img
              src="/images/logo.svg"
              alt="EasyTV"
              width="112"
              height="29"
              class="h-7 w-auto max-w-[min(140px,36vw)] shrink-0 object-contain object-left sm:h-8"
            >
          </button>

          <div class="flex shrink-0 items-center gap-5">
            <SiteLocaleSwitcher />
            <ThemeToggle />
            <button
              type="button"
              class="trash-modal__close ea-simple-shell__close"
              :aria-label="`${t('关闭')} (Esc)`"
              @click="close"
            >
              <UIcon name="i-lucide-x" class="size-5" />
              <span class="canvas-tip canvas-tip--down">{{ t('关闭') }} <kbd>Esc</kbd></span>
            </button>
          </div>
        </div>
      </header>

      <main class="ea-simple-shell__main flex min-h-0 flex-1 justify-start px-4 py-8 sm:px-6 lg:px-8">
        <LegalArticle
          :title="document.title"
          :updated-at="document.updatedAt"
          :intro="document.intro"
          :sections="document.sections"
        />
      </main>

      <footer class="ea-simple-shell__footer shrink-0 border-t py-6">
        <p class="text-center text-sm">
          © {{ new Date().getFullYear() }} EasyTV
        </p>
      </footer>
    </div>
  </Teleport>
</template>
