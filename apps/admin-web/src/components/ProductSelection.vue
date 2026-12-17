<script setup lang="ts">
import {computed,ref} from 'vue';
import {ProductPagesSchema,productPageSettings,type ProductPages,type ProductPage} from '@drama/contracts';
const props=defineProps<{readonly?:boolean;ids:string[];recommended:string|null;pages?:unknown;options:{value:string|number;label:string;kind?:string;disabled?:boolean}[]}>();
const emit=defineEmits<{change:[value:{ids:string[];recommended:string|null;pages:ProductPages}]}>();
const sections=[{key:'all',label:'K币与会员'},{key:'member',label:'会员页面'}] satisfies {key:ProductPage;label:string}[];
const dragging=ref<{page:ProductPage;id:string}|null>(null),dropTarget=ref<{id:string;after:boolean}|null>(null),announcement=ref('');
const settings=computed(()=>normalize(props.ids));
function normalize(ids:string[]){
 const parsed=ProductPagesSchema.nullable().optional().parse(props.pages);
 return productPageSettings(ids.map(id=>({id,kind:props.options.find(p=>String(p.value)===id)?.kind==='member'?'member':'coin'})),parsed,props.recommended);
}
function update(ids:string[]){if(props.readonly)return;emit('change',{ids,recommended:null,pages:normalize(ids)});}
function changePage(key:ProductPage,page:ProductPages[ProductPage]){if(props.readonly)return;emit('change',{ids:props.ids,recommended:null,pages:{...settings.value,[key]:page}});}
function move(key:ProductPage,index:number,offset:number){const page=settings.value[key],order=[...page.order];const next=index+offset;if(next<0||next>=order.length)return;[order[index],order[next]]=[order[next]!,order[index]!];changePage(key,{...page,order});}
function end(){dragging.value=null;dropTarget.value=null;}
function start(event:DragEvent,page:ProductPage,id:string){if(props.readonly||settings.value[page].order.length<2){event.preventDefault();return;}dragging.value={page,id};if(event.dataTransfer){event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',id);}}
function over(event:DragEvent,page:ProductPage,id:string){if(!dragging.value||dragging.value.page!==page||dragging.value.id===id)return;event.preventDefault();if(event.dataTransfer)event.dataTransfer.dropEffect='move';if(event.currentTarget instanceof HTMLElement){const rect=event.currentTarget.getBoundingClientRect();dropTarget.value={id,after:event.clientY>rect.top+rect.height/2};}}
function leave(event:DragEvent,id:string){if(event.currentTarget instanceof HTMLElement&&event.relatedTarget instanceof Node&&event.currentTarget.contains(event.relatedTarget))return;if(dropTarget.value?.id===id)dropTarget.value=null;}
function drop(event:DragEvent,key:ProductPage,id:string){const moving=dragging.value,target=dropTarget.value;if(!moving||moving.page!==key||target?.id!==id)return;event.preventDefault();const page=settings.value[key];if(!page.order.includes(moving.id)||!page.order.includes(id)){end();return;}const order=page.order.filter(value=>value!==moving.id);order.splice(order.indexOf(id)+(target.after?1:0),0,moving.id);changePage(key,{...page,order});announcement.value=`已调整${label(moving.id)}的位置`;end();}
function keyMove(event:KeyboardEvent,key:ProductPage,index:number){if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;event.preventDefault();move(key,index,event.key==='ArrowUp'?-1:1);}
function label(id:string){return props.options.find(option=>String(option.value)===id)?.label||`商品 ${id}（不可用）`;}
</script>
<template><div class="product-selection">
 <el-select v-if="!readonly" :model-value="ids" multiple filterable clearable placeholder="请选择销售商品；留空不销售" @update:model-value="update"><el-option v-for="option in options" :key="String(option.value)" :value="String(option.value)" :label="option.label" :disabled="option.disabled"/></el-select>
 <section v-for="section in sections" :key="section.key" class="product-page">
  <h4>{{section.label}}</h4>
  <p v-if="!readonly" class="sort-help">拖拽左侧手柄调整商品顺序，也可聚焦手柄后按上下方向键排序。</p>
  <p v-if="!settings[section.key].order.length" class="muted">{{section.key==='member'?'尚未选择会员商品':'尚未选择销售商品'}}</p>
  <div v-if="settings[section.key].order.length" class="product-list" :aria-label="section.label+'商品排序'">
   <div v-for="(id,index) in settings[section.key].order" :key="id" :data-product-id="id" class="product-order" :class="{'is-dragging':dragging?.page===section.key&&dragging.id===id,'drop-before':dragging?.page===section.key&&dropTarget?.id===id&&!dropTarget.after,'drop-after':dragging?.page===section.key&&dropTarget?.id===id&&dropTarget.after}" @dragover="over($event,section.key,id)" @drop="drop($event,section.key,id)" @dragleave="leave($event,id)">
    <button v-if="!readonly" type="button" class="drag-handle" :draggable="settings[section.key].order.length>1" :disabled="settings[section.key].order.length<2" :aria-label="'拖拽排序：'+label(id)" @dragstart="start($event,section.key,id)" @dragend="end" @keydown="keyMove($event,section.key,index)"><svg width="16" height="20" viewBox="0 0 16 20" fill="currentColor" aria-hidden="true"><circle v-for="(_,i) in 6" :key="i" :cx="i%2===0?5:11" :cy="4+Math.floor(i/2)*6" r="1.4"/></svg></button>
    <span class="product-number">{{index+1}}</span><span class="product-name">{{label(id)}}</span>
   </div>
  </div>
  <label :id="'default-'+section.key">默认选中商品</label><span v-if="readonly">{{settings[section.key].defaultProductId?label(String(settings[section.key].defaultProductId)):'未指定，默认选中本页第一件可售商品'}}</span><el-select v-else :aria-labelledby="'default-'+section.key" :model-value="settings[section.key].defaultProductId??''" clearable placeholder="未指定，默认选中本页第一件可售商品" :disabled="!settings[section.key].order.length" @update:model-value="(value:string)=>changePage(section.key,{...settings[section.key],defaultProductId:value||null})"><el-option v-for="id in settings[section.key].order" :key="id" :value="id" :label="label(id)"/></el-select>
 </section>
 <p class="sr-only" aria-live="polite">{{announcement}}</p>
 <small>两页排序独立；播放器付费弹窗沿用“K币与会员”。不可售商品不展示，默认商品不可售时选中本页首件可售商品。</small>
</div></template>
<style scoped>.product-selection{display:grid;gap:24px;width:100%}.product-page{display:grid;gap:12px}.product-page h4{margin:0;font-size:14px;color:var(--el-text-color-primary)}.sort-help{margin:0;font-size:12px;color:#929aa8;line-height:20px}.product-list{border:1px solid var(--el-border-color-light);border-radius:8px;overflow:visible}.product-order{position:relative;display:flex;gap:10px;align-items:center;min-height:58px;padding:10px 16px;box-sizing:border-box}.product-order+.product-order{border-top:1px solid var(--el-border-color-lighter)}.product-order:hover{background:#fafbfc}.product-order:first-child{border-radius:8px 8px 0 0}.product-order:last-child{border-radius:0 0 8px 8px}.product-name{flex:1;min-width:0;overflow-wrap:anywhere}.product-number{flex-shrink:0;color:#929aa8;font-size:12px;min-width:18px}.drag-handle{display:flex;align-items:center;justify-content:center;flex-shrink:0;width:28px;height:32px;padding:0;border:0;border-radius:5px;color:#929aa8;background:transparent;cursor:grab;touch-action:none}.drag-handle:active{cursor:grabbing}.drag-handle:hover{background:var(--el-color-primary-light-9);color:var(--el-color-primary)}.drag-handle:disabled{opacity:.35;cursor:default}.drag-handle:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:2px}.is-dragging{opacity:.4}.drop-before::before,.drop-after::after{content:'';position:absolute;left:0;right:0;height:3px;border-radius:2px;background:var(--el-color-primary);z-index:1;pointer-events:none}.drop-before::before{top:-2px}.drop-after::after{bottom:-2px}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.product-selection small,.muted{color:#777}.product-selection label{font-size:13px}</style>
