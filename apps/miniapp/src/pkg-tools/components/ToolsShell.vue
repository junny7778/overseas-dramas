<script setup lang="ts">
import AssociationNotice from '../../components/AssociationNotice.vue';
import {ref} from 'vue';
import {onLoad} from '@dcloudio/uni-app';
import type {Bootstrap,OperationResponse} from '@drama/contracts';
type ToolId=OperationResponse<'toolFavorites'>['items'][number];
import ToolBox from './ToolBox.vue';
import AppIcon from '../../components/AppIcon.vue';
import SiteTabIcon from '../../components/SiteTabIcon.vue';
import {client,ensureSession} from '../../services/api';
import {tools} from '../../services/tools';
import {toast} from '../../services/platform';
import {track} from '../../services/telemetry';
const props=defineProps<{page:'tools'|'favorites'|'tool'|'about'}>();
defineOptions({inheritAttrs:false});
import {siteTheme} from '../../services/site-layout';
import {templateRuntime} from '../../templates/runtime';
const bootstrap=ref<Bootstrap>();
const favorites=ref<ToolId[]>([]),toolId=ref('base64'),title=ref(''),error=ref(''),agreements=ref<OperationResponse<'agreements'>['items']>([]),agreement=ref<OperationResponse<'agreement'>>();
onLoad(async options=>{track('page_view',{page:props.page,source:'tools'});toolId.value=options?.toolId||'base64';if(props.page==='tool')title.value=tools.find(t=>t.id===toolId.value)?.title||'工具详情';try{bootstrap.value=await client.call('bootstrap');templateRuntime(bootstrap.value);await ensureSession();favorites.value=(await client.call('toolFavorites')).items;if(props.page==='about')agreements.value=(await client.call('agreements')).items;}catch(e){error.value=e instanceof Error?e.message:'网络异常，工具仍可在本机使用'}});
function go(next:string){if(next==='tool'){uni.navigateTo({url:`/pkg-tools/detail/index?toolId=${toolId.value}`});return;}const path=next==='tools'?'home':next;if(next==='tools'||next==='favorites')uni.redirectTo({url:`/pkg-tools/${path}/index`});else uni.navigateTo({url:`/pkg-tools/${path}/index`});}
function toolIdentifier(id:string):ToolId {const found=tools.find(item=>item.id===id);if(!found)throw new Error('工具不存在');return found.id;}
let favoriteQueue=Promise.resolve();
async function favorite(id:string){favoriteQueue=favoriteQueue.then(async()=>{try{favorites.value=(await client.call('saveToolFavorites',{body:{items:favorites.value.some(value=>value===id)?favorites.value.filter(x=>x!==id):[...favorites.value,toolIdentifier(id)]}})).items;toast('收藏已更新')}catch(e){toast(e instanceof Error?e.message:'收藏失败')}});return favoriteQueue;}
async function removeFavorites(ids:string[]){try{favorites.value=(await client.call('saveToolFavorites',{body:{items:favorites.value.filter(id=>!ids.includes(id))}})).items;toast('已取消收藏')}catch(e){toast(e instanceof Error?e.message:'更新失败')}}
async function read(id:string){try{agreement.value=await client.call('agreement',{params:{id:id}});}catch(e){toast(e instanceof Error?e.message:'协议加载失败')}}
function back(){if(agreement.value){agreement.value=undefined;return;}uni.navigateBack({fail:()=>uni.reLaunch({url:'/pkg-tools/home/index'})})}
</script>
<template><view class="app blue" :style="siteTheme(bootstrap?.theme)"><view class="nav"><button v-if="page==='tool'||page==='about'" class="back" @click="back"><AppIcon name="back" color="blue"/></button><text class="title">{{agreement?.title||title||(page==='tools'?'实用工具箱':page==='favorites'?'我的收藏':page==='about'?'关于与协议':'工具详情')}}</text><view class="capsule"><text>···</text><text>│</text><text>◉</text></view></view><view v-if="error" class="error">{{error}}</view><ToolBox v-if="page!=='about'" :page="page" :favorites="favorites" :tool-id="toolId" @favorite="favorite" @remove="removeFavorites" @open="go" @select="toolId=$event" @title="title=$event"/><view v-else class="content"><view v-if="agreement" class="card"><text class="agreement-text" selectable>{{agreement.content}}</text><view class="muted">运营主体：{{agreement.operator}}</view></view><template v-else><view class="brand"><image :src="bootstrap?.logoUrl||'/static/icons/toolbox.png'"/><text class="muted">v1.0.0</text></view><view class="card"><button v-for="a in agreements" :key="a.id" class="menu-row full action-entry" @click="read(a.id)">{{a.title}} ›</button></view></template></view><view v-if="page==='tools'||page==='favorites'" class="tabs"><button class="action-nav" v-for="tab in [{route:'tools',title:'工具'},{route:'favorites',title:'收藏'}]" :key="tab.route" :class="{active:page===tab.route}" @click="go(tab.route)"><SiteTabIcon :config="bootstrap" :route="tab.route" :active="page===tab.route"/><text>{{tab.title}}</text></button></view></view><AssociationNotice/></template>
<style scoped>.brand{text-align:center;padding:35px}.brand image{width:100px;height:100px;margin:0 auto 20px}.agreement-text{display:block;white-space:pre-wrap;line-height:1.9;padding:10px 0 20px}</style>
