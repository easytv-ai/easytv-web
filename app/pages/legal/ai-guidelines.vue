<script setup lang="ts">
definePageMeta({
  layout: 'simple',
})

const docs = useLegalDocuments()
const aiGuidelinesDocument = computed(() => docs.value.aiGuidelinesDocument)

useHead({
  title: () => aiGuidelinesDocument.value.title,
})
</script>

<template>
  <LegalArticle
    :title="aiGuidelinesDocument.title"
    :updated-at="aiGuidelinesDocument.updatedAt"
    :intro="aiGuidelinesDocument.intro"
    :sections="aiGuidelinesDocument.sections"
  />
</template>
