/** Normalize WeChat URL Link extra query before any routing or payment recovery. */
export function entryQuery(value: unknown): Record<string,string> {
 const source=value&&typeof value==='object'?value:{};
 const result:Record<string,string>={};
 const add=(key:string,value:string)=>{if(value.length>2048)throw new Error('打开参数过长，请重新打开推广链接');if(result[key]!==undefined&&result[key]!==value)throw new Error('打开参数冲突，请重新打开推广链接');result[key]=value;};
 for(const [key,value] of Object.entries(source))if(typeof value==='string'&&key!=='query')add(key,value);
 const extra=result.query;delete result.query;
 const nested='query' in source&&typeof source.query==='string'?source.query:extra;
 if(nested){for(const pair of nested.replace(/^\?/, '').split('&')){const i=pair.indexOf('=');if(i<0)continue;try{add(decodeURIComponent(pair.slice(0,i)),decodeURIComponent(pair.slice(i+1).replace(/\+/g,' ')));}catch{throw new Error('打开参数无效，请重新打开推广链接');}}}
 if(result.pl){add('promoLinkId',result.pl);delete result.pl;}
 if(result.jt){add('jumpToken',result.jt);delete result.jt;}
 if(result.cq){const decoded=decodeURIComponent(result.cq);delete result.cq;for(const pair of decoded.split('&')){const i=pair.indexOf('=');if(i>=0)add(decodeURIComponent(pair.slice(0,i)),decodeURIComponent(pair.slice(i+1)));}}
 if(result.promotionContext&&(result.promoLinkId||result.jumpToken))throw new Error('打开参数冲突，请重新打开推广链接');
 return result;
}
export function hasEntryTarget(query:Record<string,string>){return Boolean(query.promoLinkId||query.pl||query.cq||query.promotionContext||query.jumpToken||query.jt||query.from==='share');}
