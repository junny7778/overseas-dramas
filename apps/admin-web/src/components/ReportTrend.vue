<script setup lang="ts">
import {computed,onMounted,onBeforeUnmount,ref} from 'vue';
const props=defineProps<{title:string;unit:'元'|'笔';data:Array<{day:string;value:number|null;live?:boolean}>;color:string}>();
const host=ref<HTMLElement>(),width=ref(600),active=ref<number|null>(null);let observer:ResizeObserver|undefined;
onMounted(()=>{observer=new ResizeObserver(entries=>{width.value=Math.max(260,entries[0]?.contentRect.width||600)});if(host.value)observer.observe(host.value)});onBeforeUnmount(()=>observer?.disconnect());
const height=250,left=64,right=16,top=24,bottom=36;
const plotWidth=computed(()=>width.value-left-right);
const scale=computed(()=>{const values=props.data.flatMap(d=>d.value===null?[]:[props.unit==='元'?d.value/100:d.value]);const low=Math.min(0,...values),high=Math.max(props.unit==='笔'?1:0.01,...values),raw=(high-low)/4;const base=10**Math.floor(Math.log10(raw));const step=Math.max(props.unit==='笔'?1:0.01,Math.ceil(raw/base)*base);return {min:Math.floor(low/step)*step,max:Math.ceil(high/step)*step,step};});
const y=(v:number)=>(height-bottom)-(v-scale.value.min)/(scale.value.max-scale.value.min)*(height-top-bottom);
const points=computed(()=>props.data.map((d,i)=>({...d,x:left+(props.data.length===1?plotWidth.value/2:i*plotWidth.value/Math.max(1,props.data.length-1)),y:d.value===null?null:y(props.unit==='元'?d.value/100:d.value)})));
const segments=computed(()=>{const out:string[]=[];let part:string[]=[];for(const p of points.value){if(p.y===null){if(part.length)out.push(part.join(' '));part=[];}else part.push(`${p.x},${p.y}`);}if(part.length)out.push(part.join(' '));return out;});
const ticks=computed(()=>{const s=scale.value,values:number[]=[];for(let v=s.min;v<=s.max+s.step/100;v+=s.step)values.push(v);return values;});
const labels=computed(()=>{const count=Math.min(props.data.length,Math.max(2,Math.min(5,Math.floor(plotWidth.value/110)+1)));return [...new Set(Array.from({length:count},(_,i)=>Math.round(i*(props.data.length-1)/Math.max(1,count-1))))].map(i=>points.value[i]!);});
const chosen=computed(()=>active.value===null?null:points.value[active.value]);
const format=(v:number)=>props.unit==='笔'?v.toLocaleString('zh-CN'):(v/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
function move(event:MouseEvent){if(!host.value||!props.data.length)return;const x=event.clientX-host.value.getBoundingClientRect().left;active.value=Math.max(0,Math.min(props.data.length-1,Math.round((x-left)/plotWidth.value*(props.data.length-1))));}
function key(event:KeyboardEvent){if(['ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();active.value=Math.max(0,Math.min(props.data.length-1,(active.value??0)+(event.key==='ArrowRight'?1:-1)));}}
</script>
<template><article class="trend-card"><h3>{{title}}</h3><div ref="host" class="plot" @mousemove="move" @mouseleave="active=null">
<svg :viewBox="`0 0 ${width} ${height}`" width="100%" :height="height" role="img" :aria-label="`${title}，纵轴${unit}，横轴日期，可用左右方向键查看每日数据`" tabindex="0" @focus="active=0" @blur="active=null" @keydown="key">
 <text x="8" y="14" class="axis">{{unit==='元'?'金额（元）':'订单数（笔）'}}</text>
 <g v-for="tick in ticks" :key="tick"><line :x1="left" :x2="width-right" :y1="y(tick)" :y2="y(tick)" :stroke="tick===0?'#c8ced8':'#edf0f5'"/><text :x="left-8" :y="y(tick)+4" text-anchor="end" class="axis">{{Number(tick.toFixed(2)).toLocaleString('zh-CN')}}</text></g>
 <polyline v-for="(segment,i) in segments" :key="i" :points="segment" fill="none" :stroke="color" stroke-width="2" vector-effect="non-scaling-stroke"/>
 <g v-for="p in points.filter(p=>p.live||data.length===1)" :key="p.day"><circle v-if="p.y!==null" :cx="p.x" :cy="p.y" r="4" fill="white" :stroke="color" stroke-width="2"/></g>
 <g v-for="p in labels" :key="p.day"><text :x="p.x" :y="height-14" :text-anchor="p.x===left?'start':p.x===width-right?'end':'middle'" class="axis">{{p.day}}</text></g>
 <g v-if="chosen"><line :x1="chosen.x" :x2="chosen.x" :y1="top" :y2="height-bottom" stroke="#a0a8b5" stroke-dasharray="4 4"/><circle v-if="chosen.y!==null" :cx="chosen.x" :cy="chosen.y" r="4" :fill="color"/></g>
</svg><div v-if="chosen" class="chart-tip" :style="{left:Math.max(0,Math.min(width-180,chosen.x-90))+'px'}" role="status"><b>{{chosen.day}}</b><span>{{chosen.value===null?'数据待补齐':format(chosen.value)+' '+unit}}</span><small v-if="chosen.live">今日截至查询时刻</small></div>
<div v-if="!data.length" class="empty">暂无数据</div></div></article></template>
<style scoped>.trend-card{padding:20px;border:1px solid #e9ecf1;border-radius:12px;min-width:0}.trend-card h3{font-size:15px;margin:0 0 20px}.plot{position:relative;min-width:0}.axis{font-size:10px;fill:#778194}.chart-tip{position:absolute;top:5px;pointer-events:none;background:#fff;box-shadow:0 3px 18px #18283a24;border:1px solid #edf0f5;border-radius:8px;padding:9px 12px;min-width:150px;font-size:12px;z-index:1}.chart-tip span,.chart-tip small{display:block;margin-top:5px}.chart-tip small{color:#8a93a3}.empty{position:absolute;inset:45% 0;text-align:center;color:#8a93a3}svg:focus{outline:1px solid #e5eaf2}</style>
