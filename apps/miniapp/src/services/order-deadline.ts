import {computed,onBeforeUnmount,ref,type Ref} from 'vue';
import type {Order} from '@drama/contracts';
export function useOrderDeadline(order:Ref<Order|undefined>,refresh:()=>Promise<void>){
 const now=ref(Date.now());let checking=false,lastCheck=0;
 const remaining=computed(()=>order.value?Math.max(0,Math.ceil((Date.parse(order.value.expiresAt)-now.value)/1000)):0);
 const pending=computed(()=>!!order.value&&['CREATED','PAYING'].includes(order.value.status));
 const payable=computed(()=>pending.value&&remaining.value>0);
 const label=computed(()=>pending.value?(remaining.value?`剩余支付时间 ${Math.floor(remaining.value/60)}:${String(remaining.value%60).padStart(2,'0')}`:'支付已截止，正在确认结果'):'');
 const timer=setInterval(()=>{now.value=Date.now();if(pending.value&&!remaining.value&&!checking&&now.value-lastCheck>=5000){checking=true;lastCheck=now.value;void refresh().catch(()=>{}).finally(()=>{checking=false})}},1000);
 onBeforeUnmount(()=>clearInterval(timer));return{payable,label,now};
}
