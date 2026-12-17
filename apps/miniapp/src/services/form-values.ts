export function inputValue(event:unknown):string {
 if(event&&typeof event==='object'&&'detail'in event){const detail=event.detail;if(detail&&typeof detail==='object'&&'value'in detail&&typeof detail.value==='string')return detail.value;}
 throw new Error('输入事件未包含当前文本');
}
