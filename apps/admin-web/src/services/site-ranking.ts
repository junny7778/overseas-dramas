import type {SiteRow} from './site-workspace';

export type RankedDrama={drama:{id:string;title:string};source:'manual'|'automatic'};
type RankingBase={key:string;dramaId:string;name:string;rank:number|null;source:RankedDrama['source']};
export type SiteRankingRow=RankingBase&({kind:'configured';record:SiteRow}|{kind:'rule'});

export function mergeSiteRanking(configs:SiteRow[],ranking:RankedDrama[]):SiteRankingRow[]{
 const configured=new Map(configs.map(record=>[String(record.drama_id),record]));
 const seen=new Set<string>();
 const result:SiteRankingRow[]=[];
 for(const [index,item]of ranking.entries()){
  const id=item.drama.id;if(seen.has(id))continue;
  const record=configured.get(id);
  // A removed manual entry stays removed while editing; saving recalculates rule results.
  if(item.source==='manual'&&!record)continue;
  seen.add(id);
  const base={key:id,dramaId:id,name:item.drama.title,rank:index+1,source:item.source};
  result.push(record?{...base,kind:'configured',record}:{...base,kind:'rule'});
 }
 for(const record of [...configs].sort((a,b)=>Number(b.weight)-Number(a.weight))){
  const id=String(record.drama_id);if(seen.has(id))continue;seen.add(id);
  result.push({key:id,dramaId:id,name:String(record.drama_name??id),rank:null,source:'manual',kind:'configured',record});
 }
 return result;
}
