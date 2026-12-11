<script setup lang="ts">
definePageMeta({
  layout: 'simple',
})

const docs = useLegalDocuments()
const privacyDocument = computed(() => docs.value.privacyDocument)

useHead({
  title: () => privacyDocument.value.title,
})
</script>

<template>
  <LegalArticle
    :title="privacyDocument.title"
    :updated-at="privacyDocument.updatedAt"
    :intro="privacyDocument.intro"
    :sections="privacyDocument.sections"
  />
</template>
