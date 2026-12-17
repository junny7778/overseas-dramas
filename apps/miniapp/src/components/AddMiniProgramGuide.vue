<script setup lang="ts">
import {isBrowser} from '../services/platform';
import {navigationInsets} from '../services/navigation-insets';
defineProps<{modelValue:boolean}>();
const emit=defineEmits<{ 'update:modelValue':[value:boolean] }>();
const insets=navigationInsets();
const browser=isBrowser();
function close(){emit('update:modelValue',false);}
</script>
<template>
 <view v-if="modelValue" class="add-guide-mask" :style="insets" @click="close" @touchmove.stop.prevent>
  <view class="add-guide-card" role="dialog" aria-label="添加到我的小程序步骤" @click.stop>
   <view class="add-guide-arrow"/>
   <view class="add-guide-title">添加到「我的小程序」步骤</view>
   <scroll-view scroll-y class="add-guide-scroll" @touchmove.stop>
    <view class="add-guide-content">
     <view v-if="browser" class="add-guide-hint">请在微信小程序内按以下步骤操作</view>
     <view class="add-guide-step">
      <view class="add-guide-dot"/><view class="add-guide-label">轻触右上角「•••」</view>
      <image class="add-guide-image" src="/static/add-guide/menu.png" mode="widthFix"/>
     </view>
     <view class="add-guide-step">
      <view class="add-guide-dot"/><view class="add-guide-label">轻触「添加到我的小程序」</view>
      <image class="add-guide-image" src="/static/add-guide/add.png" mode="widthFix"/>
     </view>
     <view class="add-guide-step add-guide-last">
      <view class="add-guide-dot"/><view class="add-guide-label">以后在微信首页下拉，即可快捷打开</view>
      <view class="add-guide-note">在「我的小程序」中找到我们，继续追剧</view>
     </view>
    </view>
   </scroll-view>
   <view class="add-guide-footer"><button class="add-guide-close" @click="close">知道了</button></view>
  </view>
 </view>
</template>
<style scoped>
.add-guide-mask{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;padding:calc(var(--native-nav-height,44px) + 16px) 20px calc(env(safe-area-inset-bottom,0px) + 20px);box-sizing:border-box}
.add-guide-card{position:relative;width:100%;max-width:380px;max-height:100%;min-height:0;background:#fff;border-radius:22px;display:flex;flex-direction:column;color:#333;box-shadow:0 12px 48px #0002}
.add-guide-arrow{position:absolute;right:32px;top:-9px;width:20px;height:20px;transform:rotate(45deg);background:#fff;border-radius:3px}
.add-guide-title{flex-shrink:0;text-align:center;font-size:18px;font-weight:600;line-height:26px;padding:24px 12px 20px}
.add-guide-scroll{min-height:0;flex:1;height:430px;max-height:calc(100vh - var(--native-nav-height,44px) - env(safe-area-inset-bottom,0px) - 190px)}
.add-guide-content{padding:0 20px 4px 26px}
.add-guide-hint{font-size:12px;color:#999;line-height:18px;margin-bottom:14px}
.add-guide-step{position:relative;border-left:1px dashed #ffd7d3;padding:0 0 18px 14px}
.add-guide-dot{position:absolute;left:-5px;top:7px;width:8px;height:8px;background:#ff665e;border-radius:50%;box-shadow:0 0 0 4px #fff0ee}
.add-guide-label{font-size:14px;line-height:22px;font-weight:400;margin-bottom:12px}
.add-guide-image{display:block;width:100%;height:auto;border-radius:14px;overflow:hidden}
.add-guide-last{border-left-color:transparent;padding-bottom:0}
.add-guide-last .add-guide-label{margin-bottom:6px}
.add-guide-note{font-size:12px;line-height:20px;color:#999}
.add-guide-footer{padding:16px 24px 20px;flex-shrink:0}
.add-guide-close{display:flex;align-items:center;justify-content:center;width:100%;height:42px;padding:0;margin:0;border:0;border-radius:24px;background:linear-gradient(100deg,#ff825d,#ff4c53);color:#fff;font-size:15px;font-weight:500;line-height:42px}
.add-guide-close::after{border:0}
</style>
