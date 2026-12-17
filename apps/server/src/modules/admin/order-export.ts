import {type Row,str,num,object} from '../../core.js';
const orderStatuses:Record<string,string>={CREATED:'待支付',PAYING:'支付中',PAID:'已支付待入账',PAID_UNCREDITED:'已支付待入账',CREDITING:'入账中',CREDITED:'已到账',CREDIT_FAILED:'入账失败',CLOSED:'已关闭',REFUNDING:'退款中',REFUNDED:'已退款'};
function csvCell(value:unknown){let text=str(value??'');if(/^\s*[=+@-]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;return `"${text.replaceAll('"','""')}"`;}
function beijingTime(value:unknown){if(!value)return '';const date=value instanceof Date?value:new Date(str(value));return new Date(date.getTime()+8*3600000).toISOString().slice(0,19).replace('T',' ');}
export function ordersCSV(data:Row[],names:{siteNames:Map<string,string>;agentNames:Map<string,string>}){
 const header=['订单号','站点名称','代理商名称','商品名称','订单金额（元）','订单状态','创建时间（北京时间）'];
 const lines=data.map(row=>{const product=object(row.product_snapshot??{});return [row.order_no,names.siteNames.get(str(row.site_id))??'历史站点',names.agentNames.get(str(row.agent_id))??'历史代理商',product.title??'',(num(row.amount_fen)/100).toFixed(2),orderStatuses[str(row.status)]??'状态待核实',beijingTime(row.created_at)].map(csvCell).join(',');});
 return '\ufeff'+[header.map(csvCell).join(','),...lines].join('\r\n');
}
export const orderExportDisposition=`attachment; filename="orders.csv"; filename*=UTF-8''${encodeURIComponent('订单明细.csv')}`;
