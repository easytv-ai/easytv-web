<script setup lang="ts">
definePageMeta({
  layout: 'simple',
})

const docs = useLegalDocuments()
const termsDocument = computed(() => docs.value.termsDocument)

useHead({
  title: () => termsDocument.value.title,
})
</script>

<template>
  <LegalArticle
    :title="termsDocument.title"
    :updated-at="termsDocument.updatedAt"
    :intro="termsDocument.intro"
    :sections="termsDocument.sections"
  />
</template>
