import {resolveProductPages,type Product,type ProductPages,type ProductPage} from '@drama/contracts';

export function purchasePage(products:readonly Product[],pages:ProductPages|undefined,key:ProductPage){
 const resolved=resolveProductPages(products,pages,products.find(p=>p.recommended===true)?.id??null)[key];
 const byId=new Map(products.map(p=>[p.id,p]));
 return {items:resolved.order.flatMap(id=>{const p=byId.get(id);return p?[p]:[]}),selectedId:resolved.defaultProductId??''};
}
