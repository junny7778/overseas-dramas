import {z} from 'zod';
import {type Context,Fault,one,exec,required,str,num,object,fail} from './core.js';
import {domain} from './platform/domain-db.js';
import {executeCompensation,executeAssetAdjustment,requestRefund} from './modules/assets/index.js';
export async function executeManagementDecision(input:Context,approvalId:string){
 const ctx=domain(input,'admin');const approval=required(await one(ctx.db,"SELECT * FROM approval WHERE id=?",[approvalId]));if(approval.status!=='approved'||['completed','partial','no_deduction','blocked','failed'].includes(str(approval.execution_status)))return;
 if(!['refund','adjust','coin_grant','member_grant'].includes(str(approval.kind))){await exec(ctx.db,"UPDATE approval SET execution_status='blocked',execution_error='该审批事项已停用，旧任务不会执行；请核查历史处理结果后从业务页面操作' WHERE id=?",[approvalId]);return;}
 const payload=object(approval.payload),actor=object(approval.execution_context),target=str(approval.target_id),siteId=z.string().nullable().parse(actor.siteId),agentId=z.string().nullable().parse(actor.agentId),adminId=z.string().parse(actor.adminId);
 try{
  if(['adjust','coin_grant','member_grant'].includes(str(approval.kind))&&!payload.requestSite)fail(409,'APPROVAL_CONTEXT_REQUIRED','历史申请缺少业务归属站点，请重新申请');
  switch(approval.kind){
   case'coin_grant':case'member_grant':{const result=await executeCompensation(input,{approvalId,personId:target,siteId:required(siteId),agentId:required(agentId),kind:approval.kind,quantity:num(approval.kind==='coin_grant'?payload.amount:payload.days),reason:str(approval.reason),requesterId:str(approval.requester_id),deciderId:adminId});await exec(ctx.db,"UPDATE approval SET payload=JSON_SET(payload,'$.result',CAST(? AS JSON)) WHERE id=?",[JSON.stringify(result),approvalId]);break;}
   case'refund':{const result=await requestRefund(input,target,approvalId,str(approval.reason));if(result.status==='failed')fail(409,'REFUND_FAILED_RESTORED','退款失败，权益已恢复');break;}
   case'adjust':{const result=await executeAssetAdjustment(input,{approvalId,personId:target,delta:num(payload.delta),siteId:required(siteId),agentId:required(agentId)});await exec(ctx.db,"UPDATE approval SET payload=JSON_SET(payload,'$.result',CAST(? AS JSON)),execution_status=?,execution_error=NULL WHERE id=?",[JSON.stringify(result),result.deducted===0?'no_deduction':result.undeducted>0?'partial':'completed',approvalId]);return;}
   default:fail(400,'APPROVAL_KIND_INVALID','未知审批类型');
  }
  await exec(ctx.db,"UPDATE approval SET execution_status='completed',execution_error=NULL WHERE id=?",[approvalId]);
 }catch(error){const permanent=error instanceof Fault&&error.status>=400&&error.status<500&&!(approval.kind==='refund'&&error.code==='REFUND_IN_PROGRESS');await exec(ctx.db,'UPDATE approval SET execution_status=?,execution_error=? WHERE id=?',[permanent?'blocked':'retrying',error instanceof Error?error.message:String(error),approvalId]);if(!permanent)throw error;}
}
