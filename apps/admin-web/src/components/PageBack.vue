<script setup lang="ts">
defineEmits<{click: []}>();
</script>

<template>
  <button type="button" class="page-back" @click="$emit('click')">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="m14 6-6 6 6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <span>返回</span>
  </button>
</template>

<style scoped>
.page-back{display:inline-flex;align-items:center;gap:4px;min-height:28px;margin:0 0 14px;padding:2px 0;border:0;border-radius:4px;background:transparent;color:#606266;font-size:14px;line-height:24px;cursor:pointer}
.page-back:hover{color:var(--el-color-primary)}
.page-back:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:4px}
.page-back svg{flex-shrink:0}
</style>
