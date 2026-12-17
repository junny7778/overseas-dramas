<script setup lang="ts">
defineProps<{title:string}>();
</script>

<template>
  <section class="config-section">
    <header class="config-section-heading"><h3>{{title}}</h3><slot name="actions"/></header>
    <div class="config-section-content"><slot/></div>
  </section>
</template>

<style scoped>
.config-section{min-width:0;margin-bottom:24px}
.config-section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.config-section-heading h3{margin:0;font-size:16px;font-weight:700;line-height:24px}
.config-section-content{min-width:0;border:1px solid var(--admin-border);border-radius:12px;padding:16px}
</style>
