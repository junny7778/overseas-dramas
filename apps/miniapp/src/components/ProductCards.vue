<script setup lang="ts">
import type {Product} from '@drama/contracts';
defineProps<{products:Product[],selectedId:string}>();
defineEmits<{select:[id:string]}>();
</script>

<template>
  <view class="product-cards">
    <button v-for="product in products" :key="product.id" class="product-card" :class="{selected:selectedId===product.id}" @click="$emit('select',product.id)">
      <text v-if="product.tag" class="product-tag">{{product.tag}}</text>
      <view class="product-name">{{product.title}}</view>
      <view class="product-price">¥{{product.priceFen/100}}</view>
      <view class="product-benefits">
        <template v-if="product.kind==='coin'">
          <text class="product-detail">{{product.coinBase}} K币</text>
          <text class="product-gift">赠送{{product.coinBonus}} K币</text>
        </template>
        <template v-else>
          <text class="product-detail">{{product.memberDays}}天</text>
          <text class="product-detail">会员剧免费看</text>
        </template>
      </view>
    </button>
  </view>
</template>

<style scoped>
.product-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.product-cards .product-card{position:relative;min-width:0;width:100%;box-sizing:border-box;padding:22px 8px 12px;border:1px solid var(--skin-border,#eee);border-radius:12px;background:var(--skin-card,#fff);color:var(--skin-text,#1a1a1a);text-align:center;white-space:normal;overflow:hidden;font-size:14px;line-height:1.4}
.product-card::after{border:0}
.product-cards .product-card.selected{border-color:var(--skin-primary,#ff5a4e);background:var(--skin-secondary,#fff3ed)}
.product-name{font-size:16px;font-weight:600;line-height:22px;margin-bottom:4px;overflow-wrap:anywhere}
.product-price{font-size:26px;font-weight:750;line-height:32px;margin:4px 0;color:var(--skin-primary,#ff5a4e)}
.product-benefits{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px 6px;min-height:22px}
.product-detail{white-space:nowrap;font-size:12px;line-height:18px;color:var(--skin-text-muted,#888)}
.product-gift{display:inline-block;white-space:nowrap;padding:2px 6px;border-radius:25px;font-size:12px;line-height:18px;color:var(--skin-primary,#ff5a4e);background:var(--skin-secondary,#fff0e9)}
.product-tag{position:absolute;top:0;right:0;background:var(--gradient,linear-gradient(100deg,#ff7a5c,#ff4a4a));border-radius:0 0 0 8px;font-size:10px;line-height:14px;color:var(--inverse,#fff);padding:4px 8px}
</style>
