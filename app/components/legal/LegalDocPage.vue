<script setup lang="ts">
defineProps<{
  title: string
  updatedAt: string
  intro?: string[]
  sections: {
    title: string
    paragraphs?: string[]
    items?: string[]
    subsections?: {
      title: string
      paragraphs?: string[]
      items?: string[]
    }[]
  }[]
}>()

const { t } = useI18n()
const router = useRouter()
const localePath = useLocalePath()
const config = useRuntimeConfig()
const { isLoggedIn } = useAuth()
const { openLogin } = useLoginModal()
const { applyThemeToDocument } = useTheme()
const siteName = String(config.public.siteName || 'EasyTV')

function goBack() {
  if (import.meta.client && window.history.state?.back)
    router.back()
  else
    void navigateTo(localePath('/'))
}

onMounted(() => {
  applyThemeToDocument()
})
</script>

<template>
  <div class="policy-page">
    <header class="policy-page__top">
      <SiteLocaleSwitcher variant="pill" />
      <button
        v-if="!isLoggedIn"
        type="button"
        class="policy-page__auth"
        @click="openLogin({ tab: 'register' })"
      >
        {{ t('legal.doc.signUpLogin') }}
      </button>
    </header>

    <main class="policy-page__main">
      <button type="button" class="policy-page__back" @click="goBack">
        <UIcon name="i-lucide-chevron-left" class="size-4" />
        {{ t('返回') }}
      </button>
      <h1>{{ siteName }} {{ title }}</h1>
      <p class="policy-page__date">
        {{ t('legal.doc.updatedAt') }}{{ updatedAt }}
      </p>
      <div class="policy-page__card">
        <LegalArticle
          bare
          :title="title"
          :updated-at="updatedAt"
          :intro="intro"
          :sections="sections"
        />
      </div>
    </main>
  </div>
</template>

<style>
html:has(.policy-page),
html:has(.policy-page) body,
html:has(.policy-page) #__nuxt {
  background: var(--st-bg);
  color: var(--st-text);
}

.policy-page {
  min-height: 100vh;
  background: var(--st-bg);
  color: var(--st-text);
}

.policy-page__top {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 22px 28px 0;
}

.locale-switcher-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 14px;
  border: 1px solid var(--st-border);
  border-radius: 999px;
  background: var(--st-elevated);
  color: var(--st-text);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.locale-switcher-pill:hover {
  background: var(--st-hover);
}

.policy-page__auth {
  height: 40px;
  padding: 0 18px;
  border: 0;
  border-radius: 999px;
  background: var(--ea-brand);
  color: var(--ea-on-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
}

.policy-page__auth:hover {
  background: var(--ea-brand-hover);
}

.policy-page__main {
  width: min(1120px, calc(100% - 48px));
  margin: 28px auto 72px;
}

.policy-page__back {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 36px;
  padding: 0 14px 0 8px;
  border: 1px solid var(--st-border);
  border-radius: 10px;
  background: var(--st-elevated);
  color: var(--st-text);
  font-size: 14px;
  cursor: pointer;
}

.policy-page__back:hover {
  background: var(--st-hover);
}

.policy-page h1 {
  margin: 22px 0 8px;
  color: var(--st-text);
  font-size: 32px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.policy-page__date {
  margin: 0 0 22px;
  color: var(--st-muted);
  font-size: 14px;
}

.policy-page__card {
  padding: 28px 32px 40px;
  border: 1px solid var(--st-border);
  border-radius: 18px;
  background: var(--st-card);
}

.policy-page .legal-article__heading,
.policy-page .legal-article__subheading {
  color: var(--st-text);
}

.policy-page .legal-article__intro,
.policy-page .legal-article__section,
.policy-page .legal-article__list {
  color: var(--st-text-soft);
}

@media (max-width: 640px) {
  .policy-page__top {
    padding: 16px 16px 0;
  }

  .policy-page__main {
    width: min(1120px, calc(100% - 32px));
    margin-top: 20px;
  }

  .policy-page h1 {
    font-size: 26px;
  }

  .policy-page__card {
    padding: 20px 16px 28px;
  }
}
</style>
