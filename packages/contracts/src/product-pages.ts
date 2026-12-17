import {z} from 'zod';

const id=z.string().regex(/^\d{1,20}$/);
const order=z.array(id).max(2000).refine(ids=>new Set(ids).size===ids.length,'商品不能重复');
export const ProductPageSchema=z.object({order,defaultProductId:id.nullable()}).strict();
export const ProductPagesSchema=z.object({all:ProductPageSchema,member:ProductPageSchema}).strict();
export type ProductPages=z.infer<typeof ProductPagesSchema>;
export type ProductPage=keyof ProductPages;
export type SaleProduct={id:string;kind:'coin'|'member'};

// Missing page settings inherit the legacy order/default. Explicit null clears a default.
export function productPageSettings(products:readonly SaleProduct[],pages:ProductPages|null|undefined,legacyDefault:string|null):ProductPages{
 const page=(key:ProductPage)=>{
  const ids=products.filter(p=>key==='all'||p.kind==='member').map(p=>p.id);
  const stored=pages?.[key];
  const sorted=[...new Set([...(stored?.order??[]),...ids])].filter(id=>ids.includes(id));
  const selected=stored?stored.defaultProductId:legacyDefault;
  return {order:sorted,defaultProductId:selected&&ids.includes(selected)?selected:null};
 };
 return {all:page('all'),member:page('member')};
}
export function resolveProductPages(products:readonly SaleProduct[],pages:ProductPages|null|undefined,legacyDefault:string|null):ProductPages{
 const result=productPageSettings(products,pages,legacyDefault);
 for(const key of ['all','member'] as const)result[key].defaultProductId??=result[key].order[0]??null;
 return result;
}
export function validateProductPages(products:readonly SaleProduct[],pages:ProductPages){
 for(const key of ['all','member'] as const){
  const allowed=new Set(products.filter(p=>key==='all'||p.kind==='member').map(p=>p.id));
  if(pages[key].order.some(id=>!allowed.has(id))||pages[key].defaultProductId&&!allowed.has(pages[key].defaultProductId))throw new Error(key==='member'?'会员页只能配置本站已选会员商品':'页面只能配置已选销售商品');
 }
}
