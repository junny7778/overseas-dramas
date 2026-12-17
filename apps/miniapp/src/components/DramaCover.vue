<script setup lang="ts">
import CoverImage from './CoverImage.vue';
defineProps<{src:string,width?:number,memberAllowed:boolean,fluid?:boolean}>();
</script>
<template>
  <view class="drama-cover" :class="{fluid}">
    <CoverImage :src="src" :width="width" class="cover-image"/>
    <text v-if="memberAllowed" class="member-badge">会员免费看</text>
  </view>
</template>
<style scoped>
.drama-cover{position:relative;width:72px;height:96px;flex:0 0 auto!important;border-radius:6px;overflow:hidden}
.drama-cover .cover-image{display:block;width:100%;height:100%}
.drama-cover .member-badge{position:absolute;right:0;bottom:0;max-width:100%;box-sizing:border-box;padding:2px 2px;border-radius:5px 0 0 0;background:linear-gradient(100deg,#f8e2b8,#e3b677);color:#5b3a12;font-size:10px;font-weight:600;line-height:16px;white-space:nowrap}
.drama-cover.fluid{width:100%;height:0;padding-bottom:150%;box-sizing:content-box}
.drama-cover.fluid .cover-image{position:absolute;inset:0;width:100%;height:100%}
</style>
