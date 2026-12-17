import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { fail } from '../core.js';

type Address = ReturnType<typeof ipaddr.process>;
type TrustedRange = readonly [Address, number];
function address(value:string):Address {
 if(!isIP(value)||value.includes('%'))throw new Error('Invalid numeric IP');
 return ipaddr.process(value);
}
export function parseTrustedProxies(value:string):TrustedRange[] {
 if(value==='')return [];
 return value.split(',').map(entry=>{
  const text=entry.trim();const parts=text.split('/');const raw=parts[0]??'';
  const parsed=address(raw);let prefix=parts.length===1?(parsed.kind()==='ipv4'?32:128):Number(parts[1]);
  if(parts.length>2||parts[1]===''||(parts.length===2&&!/^\d+$/.test(parts[1]??'')))throw new Error('Invalid proxy CIDR');
  if(isIP(raw)===6&&parsed.kind()==='ipv4'&&parts.length===2)prefix-=96;
  if(!Number.isInteger(prefix)||prefix<=0||prefix>(parsed.kind()==='ipv4'?32:128))throw new Error('Proxy CIDR must not trust all addresses');
  return [parsed,prefix] as const;
 });
}
export function resolveClientIp(remoteAddress:string,forwarded:string|string[]|undefined,trusted:TrustedRange[]):string {
 const remote=address(remoteAddress);
 const trusts=(ip:Address)=>trusted.some(([network,prefix])=>network.kind()===ip.kind()&&ip.match(network,prefix));
 if(!trusts(remote)||forwarded===undefined)return remote.toString();
 const raw=Array.isArray(forwarded)?forwarded.join(','):forwarded;
 if(raw.length>2048)fail(400,'INVALID_FORWARDED_FOR','代理地址链无效');
 const values=raw.split(',');if(values.length>32)fail(400,'INVALID_FORWARDED_FOR','代理地址链过长');
 let chain:Address[];
 try{chain=values.map(value=>address(value.trim()));}catch{fail(400,'INVALID_FORWARDED_FOR','代理地址链无效');}
 let current=remote;
 for(let index=chain.length-1;index>=0&&trusts(current);index--){const next=chain[index];if(next)current=next;}
 return current.toString();
}
