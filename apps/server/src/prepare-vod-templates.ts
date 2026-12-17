import { resolve, isAbsolute } from 'node:path';
import { prepareVodTemplates, transcodeTemplate, videoProfiles } from './platform/video-quality.js';
import { vodApi } from './platform/tencent-vod.js';
import { validatePrivateFile, writePrivateFile } from './platform/private-file.js';
const args=process.argv.slice(2);
if(args.length===0||args[0]==='--plan'){
 process.stdout.write(JSON.stringify({templates:videoProfiles.map(transcodeTemplate),procedure:'drama-quality-v1'},null,2)+'\n');
}else if(args[0]==='--apply'&&args[1]==='--output'&&args.length===3&&args[2]&&isAbsolute(args[2])){
 const path=resolve(args[2]);await validatePrivateFile(path);
 const result=await prepareVodTemplates(vodApi);
 await writePrivateFile(path,Object.entries(result).map(([key,value])=>`${key}=${value}`).join('\n')+'\n');
 process.stdout.write('VOD templates prepared; private environment file written.\n');
}else throw new Error('Usage: prepare-vod-templates --plan | --apply --output /absolute/private/vod.env');
