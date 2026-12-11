<script setup lang="ts">
definePageMeta({
  layout: false,
})

const docs = useLegalDocuments()
const aiGuidelinesDocument = computed(() => docs.value.aiGuidelinesDocument)

useHead({
  title: () => aiGuidelinesDocument.value.title,
})
</script>

<template>
  <LegalDocPage
    :title="aiGuidelinesDocument.title"
    :updated-at="aiGuidelinesDocument.updatedAt"
    :intro="aiGuidelinesDocument.intro"
    :sections="aiGuidelinesDocument.sections"
  />
</template>
