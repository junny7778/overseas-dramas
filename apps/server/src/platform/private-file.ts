import { constants } from 'node:fs';
import { open, lstat, mkdir, rename, unlink } from 'node:fs/promises';
import { dirname, basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
export async function validatePrivateFile(path:string){
 const parent=dirname(path);await mkdir(parent,{recursive:true,mode:0o700});
 const directory=await lstat(parent);
 if(directory.isSymbolicLink()||!directory.isDirectory()||directory.uid!==process.getuid?.()||(directory.mode&0o022)!==0)throw new Error('Private output directory must be owned and not writable by others');
 const check=async()=>{try{const current=await lstat(path);if(current.isSymbolicLink()||!current.isFile()||current.uid!==process.getuid?.()||current.nlink!==1)throw new Error('Private output must be an owned regular file without links');}catch(error){if(!(error&&typeof error==='object'&&'code'in error&&error.code==='ENOENT'))throw error;}};
 await check();
 return {parent,check};
}
export async function writePrivateFile(path:string,contents:string){
 const {parent,check}=await validatePrivateFile(path);
 const temporary=join(parent,`.${basename(path)}-${randomUUID()}`);
 try{
  const file=await open(temporary,constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);
  try{await file.chmod(0o600);await file.writeFile(contents);await file.sync();}finally{await file.close();}
  await check();await rename(temporary,path);
  const folder=await open(parent,constants.O_RDONLY);try{await folder.sync();}finally{await folder.close();}
 }finally{await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;});}
}
