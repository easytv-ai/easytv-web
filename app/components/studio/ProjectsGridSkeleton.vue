<template>
  <div class="projects-grid" aria-hidden="true">
    <article v-for="n in 8" :key="n" class="projects-card projects-card--skeleton">
      <USkeleton class="projects-card__thumb" />
      <div class="projects-card__meta">
        <div class="projects-card__text">
          <USkeleton class="h-3.5 w-3/5" />
          <USkeleton class="mt-1.5 h-3 w-2/5" />
        </div>
      </div>
    </article>
  </div>
</template>
