export function reportRange(days:number,at=new Date()){
 const today=new Date(at.getTime()+8*3600000).toISOString().slice(0,10);
 const end=new Date(`${today}T00:00:00Z`).getTime();
 return [new Date(end-(days-1)*86400000).toISOString().slice(0,10),new Date(end).toISOString().slice(0,10)];
}
