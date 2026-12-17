<script setup lang="ts">
import {inputValue} from '../../services/form-values';
import {computed,ref,watch} from 'vue';
import AppIcon from '../../components/AppIcon.vue';
import {tools,runTool} from '../../services/tools';
import {clipboard,paste,toast} from '../../services/platform';
const props=defineProps<{favorites:string[],page:'tools'|'favorites'|'tool',toolId?:string}>();
const emit=defineEmits<{favorite:[id:string],remove:[ids:string[]],open:[page:'tools'|'favorites'|'tool'|'about'],title:[title:string],select:[id:string]}>();
const search=ref(''),category=ref('全部'),active=ref<typeof tools[number]>(tools[3]),input=ref(''),output=ref(''),editing=ref(false),selected=ref<string[]>([]);
const filtered=computed(()=>tools.filter(t=>(props.page!=='favorites'||props.favorites.includes(t.id))&&(category.value==='全部'||t.category===category.value)&&t.title.includes(search.value)));
watch(()=>props.toolId,id=>{const found=tools.find(t=>t.id===id);if(found){active.value=found;const draft:unknown=uni.getStorageSync(`tool-draft:${id}`);if(draft&&typeof draft==='object'&&'input' in draft&&typeof draft.input==='string'&&'output' in draft&&typeof draft.output==='string'){input.value=draft.input;output.value=draft.output;}}},{immediate:true});
watch([input,output],()=>{if(props.page==='tool'&&active.value)uni.setStorageSync(`tool-draft:${active.value.id}`,{input:input.value,output:output.value})});
function open(t:typeof tools[number]) {active.value=t;input.value='';output.value='';emit('title',t.title);emit('select',t.id);emit('open','tool')}
function run(decode=false) {try{output.value=runTool(active.value?.id||'',input.value,decode)}catch(e){output.value='';toast(e instanceof Error?e.message:'转换失败')}}
async function doPaste(){try{input.value=await paste()}catch{toast('请在输入框内长按粘贴')}}
function removeSelected(){emit('remove',[...selected.value]);selected.value=[];editing.value=false;}
</script>
<template>
 <view v-if="page!=='tool'" class="content">
  <input v-if="page==='tools'" v-model="search" class="field" placeholder="⌕ 搜索工具" />
  <view v-if="page==='tools'" class="welcome between"><view><view class="heading">常用小工具，随手就能用</view><text class="muted">输入内容均在本机处理</text></view><image src="/static/icons/toolbox.png" class="logo" /></view>
  <view v-if="page==='tools'" class="chips"><button v-for="c in ['全部','文本工具','格式转换','随机生成','颜色工具']" :key="c" class="chip action-filter" :class="{active:c===category}" @click="category=c">{{c}}</button></view>
  <view v-else class="between manage"><text>{{favorites.length}}个收藏</text><button class="action-text" @click="editing=!editing">{{editing?'完成':'管理'}}</button></view>
  <view class="grid2"><view v-for="tool in filtered" :key="tool.id" class="card tool-card"><button @click="open(tool)"><image :src="'/static/icons/'+tool.icon+'.png'" class="tool-icon" /><view class="heading">{{tool.title}}</view><text class="muted">{{tool.desc}}</text></button><button class="star" :class="{on:favorites.includes(tool.id)}" @click="editing?(selected.includes(tool.id)?selected=selected.filter(x=>x!==tool.id):selected.push(tool.id)):emit('favorite',tool.id)"><text v-if="editing">{{selected.includes(tool.id)?'●':'○'}}</text><AppIcon v-else name="star" :color="favorites.includes(tool.id)?'blue':'gray'" :size="24"/></button></view></view>
  <view v-if="!filtered.length" class="empty"><image src="/static/icons/stateEmpty.png"/><view>还没有收藏工具</view><button class="primary action-main" @click="emit('open','tools')">去看看</button></view>
  <view v-if="editing" class="row"><button class="secondary action-secondary" @click="selected=[...favorites]">全选</button><button class="primary action-main" :disabled="!selected.length" @click="removeSelected">取消收藏（{{selected.length}}）</button></view>
  <button class="about action-text" @click="emit('open','about')">关于与协议 ›</button>
 </view>
 <view v-else-if="active" class="content">
  <view class="between explain"><text class="muted">{{active.desc}}，所有内容仅在本机处理</text><button class="star" @click="emit('favorite',active.id)"><AppIcon name="star" :color="favorites.includes(active.id)?'blue':'gray'" :size="24"/></button></view>
  <view v-if="active.id!=='uuid'" class="card"><view class="between"><text class="heading">输入内容</text><view class="row"><button class="action-text" @click="input='';output=''">清空</button><button class="action-text" @click="doPaste">粘贴</button></view></view><textarea v-model="input" @blur="input = inputValue($event)" class="field tool-input" placeholder="输入需要处理的内容" :maxlength="-1" /><view class="row actions"><button class="primary action-main" @click="run()">{{['base64','url'].includes(active.id)?'编码':'开始处理'}}</button><button v-if="['base64','url'].includes(active.id)" class="secondary action-secondary" @click="run(true)">解码</button></view></view>
  <button v-else class="primary action-main" @click="run()">生成UUID</button><view class="space"/>
  <view class="card"><view class="between"><text class="heading">处理结果</text><button class="action-text" @click="output?clipboard(output):toast('暂无结果')">复制</button></view><text selectable class="output">{{output||'暂无结果'}}</text><view v-if="active.id==='hex'&&output" class="color-preview" :style="{background:output}"/><view class="muted">ⓘ 本机处理，不上传输入内容</view></view>
 </view>
</template>
<style scoped>.welcome{padding:26px 8px}.welcome .heading{font-size:18px;max-width:220px}.logo{width:92px;height:92px}.tool-card{position:relative;padding:18px 12px}.tool-card>button:first-child{width:100%;text-align:left}.tool-icon{width:56px;height:56px;margin-bottom:12px}.tool-card .heading{font-size:15px;margin-bottom:6px}.star{font-size:25px;color:#aaa}.tool-card .star{position:absolute;right:11px;top:13px}.star.on{color:var(--skin-tools-primary,#3a7bff)}.about{margin:28px auto;color:var(--skin-text-muted,#888)}.manage{padding-bottom:18px}.explain{padding:10px 0 20px}.tool-input{min-height:170px;line-height:1.7}.actions{margin-top:18px}.actions button{flex:1}.output{display:block;min-height:110px;white-space:pre-wrap;word-break:break-all;line-height:1.7}.color-preview{height:50px;border-radius:8px;margin:12px 0}</style>
