export function feedbackRequestId(){return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.floor(Math.random()*16);return(c==='x'?r:(r&3)|8).toString(16)});}
export const feedbackTypeLabels:Record<string,string>={content:'内容问题',payment:'付费问题',playback:'播放问题',infringement:'侵权投诉',other:'其他'};
export const feedbackStatusLabels:Record<string,string>={open:'待处理',processing:'处理中',waiting:'待补充',resolved:'已解决',closed:'已解决'};
export function feedbackDate(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?'':`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')} ${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;}
