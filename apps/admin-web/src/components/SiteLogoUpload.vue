<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,reactive,ref,shallowRef,watch} from 'vue';
import {ElMessage} from 'element-plus';
import {humanError} from '../services/presentation';
import {readLogo,drawLogo,encodeLogo,uploadLogo} from '../services/site-logo';
const props=defineProps<{modelValue:string;siteId?:string|undefined}>();
const emit=defineEmits<{'update:modelValue':[string];busy:[boolean]}>();
const phase=ref<'idle'|'reading'|'cropping'|'uploading'>('idle'),input=ref<HTMLInputElement>(),canvas=ref<HTMLCanvasElement>(),image=shallowRef<HTMLImageElement>();
const crop=reactive({zoom:1,x:50,y:50}),open=computed(()=>phase.value==='cropping'||phase.value==='uploading');
let disposed=false;
watch(phase,value=>emit('busy',value!=='idle'));
function draw(){if(canvas.value&&image.value)drawLogo(canvas.value,image.value,crop)}
watch(crop,draw,{flush:'post'});
async function select(event:Event){
 const target=event.target;if(!(target instanceof HTMLInputElement))return;const file=target.files?.[0];target.value='';if(!file)return;
 phase.value='reading';try{const value=await readLogo(file);if(disposed)return;image.value=value;Object.assign(crop,{zoom:1,x:50,y:50});phase.value='cropping';await nextTick();draw();}catch(error){if(!disposed){phase.value='idle';ElMessage.error(humanError(error))}}
}
function cancel(){if(phase.value==='uploading')return;image.value=undefined;phase.value='idle'}
async function upload(){
 if(!canvas.value||phase.value!=='cropping')return;phase.value='uploading';
 try{draw();const blob=await encodeLogo(canvas.value);if(disposed)return;const url=await uploadLogo(blob,props.siteId);if(disposed)return;emit('update:modelValue',url);image.value=undefined;phase.value='idle';}catch(error){if(!disposed){phase.value='cropping';ElMessage.error(humanError(error))}}
}
let drag:{x:number;y:number;cx:number;cy:number}|undefined;
function down(event:PointerEvent){if(phase.value!=='cropping')return;drag={x:event.clientX,y:event.clientY,cx:crop.x,cy:crop.y};canvas.value?.setPointerCapture(event.pointerId)}
function move(event:PointerEvent){if(!drag||!image.value||!canvas.value)return;const side=Math.min(image.value.naturalWidth,image.value.naturalHeight)/crop.zoom,scale=side/canvas.value.getBoundingClientRect().width;
 const xRange=image.value.naturalWidth-side,yRange=image.value.naturalHeight-side;
 if(xRange)crop.x=Math.min(100,Math.max(0,drag.cx-(event.clientX-drag.x)*scale/xRange*100));
 if(yRange)crop.y=Math.min(100,Math.max(0,drag.cy-(event.clientY-drag.y)*scale/yRange*100));
}
onBeforeUnmount(()=>{disposed=true;emit('busy',false)});
</script>
<template><div class="site-logo-upload" :aria-busy="phase!=='idle'"><input ref="input" class="file-input" type="file" accept="image/png,image/jpeg,image/webp" aria-label="选择站点标志图片" @change="select"/>
<div v-if="modelValue" class="logo-tile"><el-image :src="modelValue" fit="contain" :preview-src-list="[modelValue]"/><button type="button" class="remove-logo" aria-label="删除站点标志" :disabled="phase!=='idle'" @click="emit('update:modelValue','')">×</button></div>
<button v-else class="logo-tile choose-logo" type="button" aria-label="上传图片" :disabled="phase!=='idle'" @click="input?.click()"><span class="upload-plus">＋</span><span>{{phase==='reading'?'读取中…':'上传图片'}}</span></button>
<p class="logo-help">支持PNG/JPEG/WebP，最大2MB；宽、高至少512像素。裁剪为512×512，自动压缩至300KB以内，支持透明背景。</p>
<el-dialog :model-value="open" title="裁剪站点标志" width="min(440px, calc(100vw - 32px))" append-to-body :close-on-click-modal="false" :close-on-press-escape="phase!=='uploading'" :show-close="phase!=='uploading'" @close="cancel" @opened="draw">
<div class="crop-body"><p>拖动图片或调整下方滑块，确认正方形Logo。</p><canvas ref="canvas" class="crop-canvas" width="512" height="512" aria-label="站点标志裁剪预览" @pointerdown="down" @pointermove="move" @pointerup="drag=undefined" @pointercancel="drag=undefined"/>
<fieldset :disabled="phase==='uploading'"><label>缩放<input v-model.number="crop.zoom" aria-label="Logo裁剪缩放" type="range" min="1" max="3" step="0.01"/></label><label>水平位置<input v-model.number="crop.x" aria-label="Logo裁剪水平位置" type="range" min="0" max="100"/></label><label>垂直位置<input v-model.number="crop.y" aria-label="Logo裁剪垂直位置" type="range" min="0" max="100"/></label></fieldset>
<el-progress v-if="phase==='uploading'" :percentage="50" :indeterminate="true" :show-text="false"/><span v-if="phase==='uploading'" role="status">正在处理并上传图片…</span></div>
<template #footer><el-button :disabled="phase==='uploading'" @click="cancel">取消</el-button><el-button type="primary" :loading="phase==='uploading'" @click="upload">确认并上传</el-button></template></el-dialog></div></template>
<style scoped>.file-input{display:none}.site-logo-upload{max-width:440px}.logo-tile{position:relative;width:128px;height:128px;border:1px dashed #f5a59c;border-radius:8px;background:#fff8f5}.logo-tile :deep(.el-image){width:100%;height:100%;border-radius:8px}.choose-logo{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:8px;color:#677184;cursor:pointer}.upload-plus{font-size:28px}.remove-logo{position:absolute;right:4px;top:4px;width:24px;height:24px;border:0;border-radius:50%;background:#363b46cc;color:white;cursor:pointer;font-size:20px;line-height:20px}.logo-help{font-size:12px;font-weight:400;line-height:1.7;color:#87909f;margin:8px 0 0}.crop-body{display:flex;flex-direction:column;gap:12px}.crop-body p{margin:0;font-size:12px;color:#87909f}.crop-canvas{width:100%;max-width:320px;aspect-ratio:1;height:auto;align-self:center;cursor:grab;touch-action:none;background:repeating-conic-gradient(#eee 0% 25%,#fff 0% 50%) 0 0/16px 16px;outline:1px solid #e0e4eb}.crop-body fieldset{border:0;padding:0;display:grid;gap:10px}.crop-body label{display:flex;align-items:center;gap:16px;font-size:12px}.crop-body input[type=range]{flex:1;accent-color:#f36559}</style>
