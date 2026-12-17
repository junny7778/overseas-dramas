export type VideoQuality='720p'|'540p';
export function selectVideoQuality(networkType:string):VideoQuality{return ['slow-2g','2g','3g'].includes(networkType.toLowerCase())?'540p':'720p';}
