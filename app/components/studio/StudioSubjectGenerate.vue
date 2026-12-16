<script setup lang="ts">
import type { useSubjectGeneration } from '~/composables/useSubjectGeneration'
import { resolveMediaUrl } from '~/utils/media'

const { dialog } = defineProps<{ dialog: ReturnType<typeof useSubjectGeneration>['dialog'] }>()
const { t } = useI18n()
const modal = ref<HTMLDialogElement>()
const labels = computed<Record<string, string>>(() => ({
  正面: t('assets.subject.genFront'),
  侧面: t('assets.subject.genSide'),
  表情: t('assets.subject.genExpression'),
  背面: t('assets.subject.genBack'),
  面部: t('assets.subject.genFace'),
  全景: t('assets.subject.genWide'),
  中景: t('assets.subject.genMedium'),
  细节: t('assets.subject.genDetail'),
}))
const replacing = computed(() => dialog.selected.some(label => dialog.existing.includes(label)))
const guide = computed(() => {
  if (!dialog.quote?.can_reference)
    return t('assets.subject.genText')
  if (dialog.existing.length)
    return t('assets.subject.genRefs')
  return dialog.selected.length > 1 ? t('assets.subject.genAnchor') : ''
})
watch(modal, el => el?.showModal(), { flush: 'post' })
</script>

<template>
  <dialog
    v-if="dialog.row"
    ref="modal"
    class="subject-generate"
    aria-labelledby="generate-title"
    @cancel.prevent="dialog.close"
    @click.self="dialog.close"
  >
    <section>
      <header>
        <img v-if="dialog.row.cover_url" :src="resolveMediaUrl(dialog.row.cover_url)" alt="">
        <div>
          <h2 id="generate-title">{{ dialog.retrying ? t('assets.subject.genRetry') : t('assets.subject.genTitle') }}</h2>
          <p>{{ dialog.row.name }}</p>
        </div>
        <button type="button" :aria-label="t('关闭')" :disabled="dialog.submitting" @click="dialog.close">
          <UIcon name="i-lucide-x" class="size-5" />
        </button>
      </header>
      <fieldset :disabled="dialog.submitting">
        <legend>{{ t('assets.subject.genAngles') }}</legend>
        <div class="angles">
          <button
            v-for="angle in dialog.options" :key="angle" type="button"
            :aria-pressed="dialog.selected.includes(angle)"
            @click="dialog.toggle(angle)"
          >
            <UIcon :name="dialog.selected.includes(angle) ? 'i-lucide-check-circle-2' : 'i-lucide-circle'" class="size-4" />
            {{ labels[angle] ?? angle }}
          </button>
        </div>
      </fieldset>
      <p v-if="dialog.quote && guide">{{ guide }}</p>
      <p v-if="replacing">{{ t('assets.subject.genReplace') }}</p>
      <div class="price" aria-live="polite">
        <div>
          <strong v-if="dialog.quoting">{{ t('加载中…') }}</strong>
          <strong v-else-if="dialog.quote">{{ t('assets.subject.genCost', { n: dialog.quote.points }) }}</strong>
          <strong v-else>—</strong>
          <p v-if="dialog.quote">{{ dialog.quote.model }}</p>
        </div>
        <span v-if="dialog.balance != null">{{ t('assets.subject.genBalance', { n: dialog.balance }) }}</span>
      </div>
      <div v-if="dialog.error" class="warning" role="alert">
        {{ dialog.error }}
        <button type="button" @click="dialog.reprice">{{ t('重试') }}</button>
      </div>
      <p v-else-if="dialog.overLimit" class="warning" role="alert">{{ t('assets.subject.genLimit') }}</p>
      <p v-else-if="dialog.missingInput" class="warning" role="alert">{{ t('assets.subject.genNeedLook') }}</p>
      <p v-else-if="dialog.insufficient" class="warning" role="alert">{{ t('assets.subject.genInsufficient') }}</p>
      <footer>
        <button type="button" :disabled="dialog.submitting" @click="dialog.close">{{ t('取消') }}</button>
        <button type="button" class="submit" :disabled="!dialog.ready" @click="dialog.submit">
          <UIcon v-if="dialog.submitting" name="i-lucide-loader-circle" class="size-4 animate-spin" />
          {{ t('assets.subject.genSubmit', { n: dialog.selected.length }) }}
        </button>
      </footer>
    </section>
  </dialog>
</template>

<style scoped>
.subject-generate { margin: auto; padding: 0; width: min(460px, 92vw); max-height: 90dvh; border: 1px solid var(--st-border); border-radius: var(--ea-radius-xl); background: var(--st-pop); color: var(--st-text); box-shadow: var(--st-shadow-soft); font-size: 14px; }
.subject-generate::backdrop { background: rgb(0 0 0 / 48%); }
section { display: grid; gap: 18px; padding: 22px; overflow-wrap: anywhere; }
header, .angles, .price, footer, button { display: flex; align-items: center; gap: 8px; }
header img { width: 44px; height: 44px; border-radius: var(--ea-radius-md); object-fit: cover; }
header div { flex: 1; min-width: 0; }
h2 { font-size: 17px; font-weight: 600; }
p, .price span { font-size: 13px; color: var(--st-muted); line-height: 1.55; }
header p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button { min-height: 36px; padding: 0 13px; border: 1px solid var(--st-border); border-radius: var(--ea-radius-md); background: transparent; color: inherit; cursor: pointer; }
button:hover:not(:disabled), button[aria-pressed="true"] { color: var(--st-plan); border-color: var(--st-plan); background: var(--st-plan-soft); }
button:disabled { opacity: .5; cursor: default; }
header button, .warning button { padding: 6px; border-color: transparent; }
fieldset { padding: 0; min-width: 0; border: 0; }
legend { margin-bottom: 10px; font-weight: 500; }
.angles, .price { flex-wrap: wrap; }
.price { background: var(--st-bg); border-radius: var(--ea-radius-lg); padding: 14px; justify-content: space-between; }
.price strong { font-size: 16px; font-variant-numeric: tabular-nums; }
.warning { color: var(--ui-error); font-size: 13px; }
.warning button { display: inline-flex; text-decoration: underline; }
footer { justify-content: flex-end; }
button.submit, button.submit:hover:not(:disabled) { color: white; background: var(--st-plan); border-color: transparent; }
</style>
