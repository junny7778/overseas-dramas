<script setup lang="ts">
import {onError,onHide,onShow} from '@dcloudio/uni-app';
import {entryQuery,hasEntryTarget} from './services/entry-query';
import {prepareVisitOnShow} from './services/api';
import {readPendingPayment,canRecoverPayment,captureAppShow} from './services/payment-return';
import {reportClientError,flushEvents} from './services/telemetry';
let shown=false;
onShow(()=>{const options=typeof uni.getEnterOptionsSync==='function'?uni.getEnterOptionsSync():{};captureAppShow(options);const wasShown=shown;shown=true;const pending=readPendingPayment();if(pending&&canRecoverPayment(pending,pending.context,options))return;if(wasShown){try{const query=entryQuery('query' in options?options.query:{});if(hasEntryTarget(query)){const suffix=Object.entries(query).map(([key,value])=>`${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');void prepareVisitOnShow(options).catch(()=>undefined);uni.reLaunch({url:`/pages/index/index?${suffix}`});return;}}catch(error){uni.showToast({title:error instanceof Error?error.message:'打开参数无效',icon:'none'});return;}}void prepareVisitOnShow(options).catch(error=>reportClientError({type:'entry',message:error instanceof Error?error.message:'入口解析失败',page:'miniapp'}));});
onError(error=>{void reportClientError({type:'runtime',message:error,page:'miniapp'})});
onHide(()=>{void flushEvents()});
</script>
<style>
@import "./theme.css";
@import "../../../shared/agreement.css";
</style>
