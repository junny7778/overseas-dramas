import {z} from 'zod';
import {type Row,num} from '../core.js';
export const FreeEpisodeNumbers=z.array(z.number().int().min(1).max(10000)).max(10000).refine(values=>new Set(values).size===values.length,'免费集号不能重复');
export function freeEpisodeNumbers(row:Row):number[]{
 const raw=row.free_episode_numbers;
 if(raw===null||raw===undefined)return Array.from({length:num(row.free_episodes)},(_,index)=>index+1);
 return FreeEpisodeNumbers.parse(typeof raw==='string'?JSON.parse(raw):raw);
}
export function episodeIsFree(row:Row,episodeNo:number){return freeEpisodeNumbers(row).includes(episodeNo);}
