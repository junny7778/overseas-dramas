import {z} from 'zod';
import {activeSiteConfig} from './site-template.js';
import {ProductPagesSchema,productPageSettings,type SaleProduct} from './product-pages.js';

export function completeSiteConfiguration(source:Record<string,unknown>,products:readonly SaleProduct[]):Record<string,unknown>{
 const config=activeSiteConfig(source);
 const ids=z.array(z.string()).parse(config.productIds);
 const byId=new Map(products.map(product=>[product.id,product]));
 const selected=ids.map(id=>byId.get(id)??{id,kind:'coin' as const});
 const pages=ProductPagesSchema.nullable().optional().parse(config.productPages);
 const legacy=z.string().nullable().optional().parse(config.recommendedProductId);
 return {...config,productPages:productPageSettings(selected,pages,legacy??null)};
}
