import {z} from 'zod';
import {fail} from '../core.js';
export const CoverUrlInput=z.string({error:'请上传短剧封面'}).trim().min(1,'请上传短剧封面').max(1000,'封面地址过长').url('封面地址无效，请重新上传').regex(/^https?:\/\//,'封面地址必须使用HTTP或HTTPS，请重新上传');
export function requireCoverUrl(value:unknown){if(typeof value!=='string'||!value.trim())fail(400,'COVER_REQUIRED','请上传短剧封面后保存');const parsed=CoverUrlInput.safeParse(value);if(!parsed.success)fail(400,'COVER_INVALID','封面地址无效，请重新上传图片');return parsed.data;}
