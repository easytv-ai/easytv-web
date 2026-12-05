<script setup lang="ts">
// 创作指南这类公开阅读页的外壳：轻页头、可滚动正文、页脚。和 simple 布局的区别是允许搜索引擎收录。
const { t } = useI18n()
const localePath = useLocalePath()
const { applyThemeToDocument } = useTheme()

onMounted(() => {
  applyThemeToDocument()
})
</script>

<template>
  <div class="reading-shell">
    <header class="reading-shell__header">
      <div class="reading-shell__bar">
        <div class="reading-shell__brand">
          <NuxtLink :to="localePath('/')" class="reading-shell__logo" aria-label="EasyTV">
            <img src="/images/logo.svg" alt="EasyTV" width="112" height="29">
          </NuxtLink>
          <span aria-hidden="true" class="reading-shell__sep">/</span>
          <NuxtLink :to="localePath('/guides')" class="reading-shell__section">{{ t('guides.name') }}</NuxtLink>
        </div>
        <div class="reading-shell__tools">
          <SiteLocaleSwitcher />
          <ThemeToggle />
          <NuxtLink :to="localePath('/agent')" class="reading-shell__cta">{{ t('guides.enterStudio') }}</NuxtLink>
        </div>
      </div>
    </header>

    <main class="reading-shell__main">
      <slot />
    </main>

    <footer class="reading-shell__footer">
      <span>© {{ new Date().getFullYear() }} EasyTV</span>
      <nav>
        <NuxtLink :to="localePath('/pricing')">{{ t('guides.footer.pricing') }}</NuxtLink>
        <NuxtLink :to="localePath('/legal/terms')">{{ t('guides.footer.terms') }}</NuxtLink>
        <NuxtLink :to="localePath('/legal/privacy')">{{ t('guides.footer.privacy') }}</NuxtLink>
      </nav>
    </footer>
  </div>
</template>
