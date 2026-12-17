import { createHash, randomBytes } from 'node:crypto';
import { fail } from '../core.js';
export function tencentPlaybackURL(base:string,key:string,expiresAt:Date,nonce=randomBytes(8).toString('hex')){const url=new URL(base);const directory=url.pathname.slice(0,url.pathname.lastIndexOf('/')+1);const t=Math.floor(expiresAt.getTime()/1000).toString(16);const signature=createHash('md5').update(key+directory+t+nonce).digest('hex');url.search='';url.searchParams.set('t',t);url.searchParams.set('us',nonce);url.searchParams.set('sign',signature);return url.toString();}
