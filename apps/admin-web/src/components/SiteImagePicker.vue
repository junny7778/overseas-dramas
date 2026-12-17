<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import UploadIcon from './UploadIcon.vue';
import {ElMessage} from 'element-plus';
import {uploadLogo} from '../services/site-logo';
import {humanError} from '../services/presentation';
const props=withDefaults(defineProps<{modelValue:string;siteId?:string|undefined;label:string;banner?:boolean;qr?:boolean;fallback?:string}>(),{banner:false,qr:false,fallback:'未设置图片'});
const emit=defineEmits<{'update:modelValue':[string];busy:[boolean]}>();
const phase=ref<'idle'|'reading'|'preview'|'uploading'>('idle'),input=ref<HTMLInputElement>(),canvas=ref<HTMLCanvasElement>(),source=shallowRef<HTMLImageElement>();
const zoom=ref(1),x=ref(50),y=ref(50),address=ref(''),error=ref(''),advanced=ref(false),failed=ref(false);
const open=computed(()=>!props.qr&&(phase.value==='preview'||phase.value==='uploading'));
let disposed=false,checking=0;
watch(phase,value=>emit('busy',value!=='idle'));
watch(()=>props.modelValue,()=>{failed.value=false;});
async function select(event:Event){
 const target=event.target;if(!(target instanceof HTMLInputElement))return;const file=target.files?.[0];target.value='';if(!file)return;
 phase.value='reading';let url='';
 try{
  if(file.size===0||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2*1024*1024)throw Error('请选择2MB以内的PNG、JPEG或WebP图片');
  url=URL.createObjectURL(file);const image=new Image();image.src=url;await image.decode();
  if(image.naturalWidth<32||image.naturalHeight<32||image.naturalWidth*image.naturalHeight>40000000)throw Error('图片过小或像素过大，请更换图片');
  if(disposed)return;source.value=image;zoom.value=1;x.value=50;y.value=50;phase.value='preview';await nextTick();draw();if(props.qr)await upload();
 }catch(cause){if(!disposed){phase.value='idle';ElMessage.error(humanError(cause));}}finally{if(url)URL.revokeObjectURL(url);}
}
function draw(){
 const image=source.value,output=canvas.value;if(!image||!output)return;
 const ratio=props.banner?2:image.naturalWidth/image.naturalHeight;
 output.width=props.banner?1200:Math.min(2048,image.naturalWidth,Math.round(2048*ratio));output.height=Math.round(output.width/ratio);
 const ctx=output.getContext('2d');if(!ctx)return;
 const width=Math.min(image.naturalWidth,image.naturalHeight*ratio)/zoom.value,height=width/ratio;
 ctx.clearRect(0,0,output.width,output.height);ctx.drawImage(image,(image.naturalWidth-width)*x.value/100,(image.naturalHeight-height)*y.value/100,width,height,0,0,output.width,output.height);
}
watch([zoom,x,y],draw,{flush:'post'});
function cancel(){if(phase.value==='uploading')return;source.value=undefined;phase.value='idle';}
async function upload(){
 if(!canvas.value)return;phase.value='uploading';
 try{
  draw();let result:Blob|undefined;
  // Preserve QR sharp edges and transparent icons before trying lossy compression.
  for(const format of ['image/png','image/webp']){if(result)break;for(const quality of [.95,.75,.5]){
   const blob=await new Promise<Blob|null>(resolve=>canvas.value?.toBlob(resolve,format,quality));
   if(blob&&blob.size<=300*1024){result=blob;break;}if(format==='image/png')break;
  }
  }
  if(!result)throw Error('图片处理后仍超过300KB，请选择较小图片');
  const url=await uploadLogo(result,props.siteId,'image');if(disposed)return;emit('update:modelValue',url);phase.value='idle';source.value=undefined;
 }catch(cause){if(!disposed){phase.value=props.qr?'idle':'preview';ElMessage.error(humanError(cause));}}
}
async function useAddress(){
 const value=address.value.trim();error.value='';
 if(!/^https?:\/\/[^\s]+$/.test(value)&&!/^\/static\/[^\s]+$/.test(value)){error.value='请输入完整图片网址或 /static/ 路径';return;}
 const attempt=++checking;phase.value='reading';
 try{const image=new Image();const loaded=new Promise<void>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('图片加载超时，请检查地址')),8000);image.onload=()=>{clearTimeout(timer);resolve();};image.onerror=()=>{clearTimeout(timer);reject(Error('图片无法加载，请检查地址'));};});image.src=value;await loaded;if(disposed||attempt!==checking)return;emit('update:modelValue',value);advanced.value=false;}catch(cause){if(!disposed)error.value=humanError(cause);}finally{if(!disposed&&attempt===checking)phase.value='idle';}
}
onBeforeUnmount(()=>{disposed=true;checking++;emit('busy',false);});
</script>
<template><div class="site-image-picker">
<template v-if="qr">
 <div class="qr-editor" :aria-busy="phase!=='idle'">
  <div v-if="modelValue" class="qr-frame qr-preview">
   <el-image :src="modelValue" :alt="label" fit="contain" :preview-src-list="[modelValue]" @error="failed=true"><template #error>图片无法加载，请删除后重新上传</template></el-image>
   <button type="button" class="qr-remove" :aria-label="'删除'+label" :disabled="phase!=='idle'" @click="emit('update:modelValue','')">×</button>
  </div>
  <label v-else class="upload-picker qr-frame" :class="{'is-busy':phase!=='idle'}">
   <span class="upload-trigger"><UploadIcon/><span>{{phase==='idle'?'上传文件':'上传中…'}}</span></span>
   <input type="file" accept="image/png,image/jpeg,image/webp" :aria-label="'上传'+label" :disabled="phase!=='idle'" @change="select"/>
   <span>支持PNG/JPEG/WebP，最大2MB；请保留二维码完整边缘</span>
  </label>
 </div>
 <small v-if="failed" role="alert">图片无法加载，请删除后重新上传。</small>
 <canvas ref="canvas" hidden/>
</template>
<template v-else><input ref="input" type="file" accept="image/png,image/jpeg,image/webp" :aria-label="'选择'+label" hidden @change="select"/>
<div v-if="modelValue" class="image-preview"><el-image :src="modelValue" :alt="label" fit="contain" :preview-src-list="[modelValue]" @error="failed=true"><template #error>图片无法加载，请更换</template></el-image><small v-if="failed" role="alert">图片无法加载，请检查地址或重新上传。</small></div><small v-else>{{fallback}}</small>
<div class="actions"><el-button :disabled="phase!=='idle'" @click="input?.click()">{{modelValue?'更换图片':'选择图片'}}</el-button><el-button v-if="modelValue" :disabled="phase!=='idle'" @click="emit('update:modelValue','')">移除</el-button><el-button link :disabled="phase!=='idle'" @click="advanced=!advanced">使用图片地址</el-button></div>
<small>PNG/JPEG/WebP，最大2MB。{{banner?'建议比例2:1，可裁剪为1200×600。':'保留原图比例，最长边2048像素。'}} {{qr?'二维码请保留完整边缘。':''}}上传后仍需保存站点。</small>
<div v-if="advanced" class="address"><el-input v-model="address" :aria-label="label+'地址'" placeholder="https://… 或 /static/…"/><el-button :loading="phase==='reading'" @click="useAddress">检查并使用</el-button><small v-if="error" role="alert">{{error}}</small></div>
<el-dialog :model-value="open" :title="banner?'裁剪轮播图片':'确认图片'" width="min(560px, calc(100vw - 32px))" append-to-body :close-on-click-modal="false" :close-on-press-escape="phase!=='uploading'" :show-close="phase!=='uploading'" @close="cancel" @opened="draw"><canvas ref="canvas" :aria-label="label+'预览'"/><fieldset v-if="banner" :disabled="phase==='uploading'"><label>缩放<input v-model.number="zoom" type="range" min="1" max="3" step="0.01"/></label><label>水平位置<input v-model.number="x" type="range" min="0" max="100"/></label><label>垂直位置<input v-model.number="y" type="range" min="0" max="100"/></label></fieldset><p>确认后上传图片，保存站点后生效。</p><template #footer><el-button :disabled="phase==='uploading'" @click="cancel">取消</el-button><el-button type="primary" :loading="phase==='uploading'" @click="upload">确认并上传</el-button></template></el-dialog>
</template></div></template>
<style scoped>.site-image-picker{width:100%;max-width:560px}.actions{display:flex;gap:8px;margin:8px 0}.actions .el-button{margin:0}small{display:block;color:#78818f;line-height:1.7}.image-preview :deep(.el-image){width:180px;height:100px;border:1px solid #eee;border-radius:8px}.address{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.address .el-input{flex:1;min-width:180px}[role=alert]{color:#c23c32}canvas{max-width:100%;max-height:320px;object-fit:contain}fieldset{border:0;display:grid;gap:8px}label{display:flex;gap:12px}input[type=range]{flex:1}</style>

<style scoped>
.qr-editor{width:160px;max-width:100%}
.qr-frame{position:relative;box-sizing:border-box;display:flex;width:100%;aspect-ratio:1;border-radius:8px;overflow:hidden}
.qr-preview{background:#f5f6f8}
.qr-preview :deep(.el-image){display:block;width:100%;height:100%}
.qr-editor .upload-picker{flex-direction:column;justify-content:center;align-items:center;gap:12px;padding:14px;border:1px dashed #e7b4a9;background:#fff9f5;text-align:center;line-height:1.7}
.qr-editor .upload-picker>span:not(.upload-trigger){font-size:12px;color:#929aa8}
.qr-editor .is-busy{cursor:wait;opacity:.6}
.qr-remove{position:absolute;top:6px;right:6px;display:flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font-size:22px;line-height:1;cursor:pointer}
.qr-remove:hover{background:rgba(0,0,0,.8)}
.qr-remove:focus-visible{outline:2px solid var(--el-color-primary);outline-offset:2px}
.qr-remove:disabled{cursor:not-allowed;opacity:.6}
</style>
