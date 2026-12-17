#!/usr/bin/env python3
"""Project JSON allowlist bridge; LogListener remains the only CLS transport."""
import argparse,glob,json,os,re,signal,stat,sys,tempfile,time
from pathlib import Path
MAX=1048576
TEXT={'request_id':r'[A-Za-z0-9_.:-]{1,128}','site_id':r'[0-9]{1,24}','person_id':r'[0-9]{1,24}','client_ip':r'[0-9A-Fa-f:.]{1,64}','role':r'[A-Za-z0-9_-]{1,32}'}
NUM={'level','time','status','response_time','responseTime'}
def normalize(line):
 if len(line.encode())>MAX:raise ValueError('log line too large')
 obj=json.loads(line)
 if not isinstance(obj,dict):raise ValueError('log must be an object')
 if 'log' in obj:
  if not isinstance(obj['log'],str):raise ValueError('invalid docker log envelope')
  obj=json.loads(obj['log'])
  if not isinstance(obj,dict):raise ValueError('inner log must be an object')
 result={}
 for key,pattern in TEXT.items():
  value=obj.get(key)
  if value is None:continue
  if type(value) not in [str,int] or not re.fullmatch(pattern,str(value)):raise ValueError('invalid structured identifier')
  result[key]=str(value)
 for key in NUM:
  value=obj.get(key)
  if value is not None:
   if type(value) not in [int,float] or not 0<=value<10**16:raise ValueError('invalid numeric log field')
   result[key]=value
 if 'level' not in result:raise ValueError('not a structured application log')
 # No msg, req, headers, body, URLs, error stack, or arbitrary string field is forwarded.
 return result

def private(path):
 p=Path(path)
 if not p.is_absolute() or p.is_symlink() or not p.is_file() or stat.S_IMODE(p.stat().st_mode)&0o077:raise ValueError('absolute private configuration required')
 return json.loads(p.read_text())
def output(path):
 p=Path(path)
 if not p.is_absolute() or p.is_symlink():raise ValueError('absolute regular output required')
 p.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
 fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_APPEND|os.O_NOFOLLOW,0o600)
 if not stat.S_ISREG(os.fstat(fd).st_mode):os.close(fd);raise ValueError('output must be regular')
 os.fchmod(fd,0o600);return os.fdopen(fd,'a')
def atomic(path,data):
 path=Path(path)
 if not path.is_absolute() or path.is_symlink():raise ValueError('absolute checkpoint required')
 path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
 fd,tmp=tempfile.mkstemp(dir=path.parent,prefix='.offset-')
 try:
  with os.fdopen(fd,'w') as f:json.dump(data,f);f.flush();os.fsync(f.fileno())
  os.replace(tmp,path)
 finally:
  if os.path.exists(tmp):os.unlink(tmp)
def run(config,once=False):
 c=private(config);patterns=c['sourcePaths']
 if not isinstance(patterns,list) or not patterns or any(not isinstance(p,str) or not Path(p).is_absolute() for p in patterns):raise ValueError('absolute source globs required')
 checkpoint=Path(c['checkpoint']);state=private(checkpoint) if checkpoint.exists() else {};stopping=False
 def stop(*args):
  nonlocal stopping;stopping=True
 signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
 written=rejected=0
 with output(c['output']) as dest:
  while not stopping:
   current=Path(c['output'])
   if current.is_symlink():raise ValueError('output symlink rejected')
   info=os.fstat(dest.fileno())
   if not current.exists() or (current.stat().st_dev,current.stat().st_ino)!=(info.st_dev,info.st_ino):dest.close();dest=output(current)
   for source in sorted(set(p for pattern in patterns for p in glob.glob(pattern))):
    p=Path(source)
    if p.suffix in ['.gz','.zip','.xz']:continue
    if p.is_symlink() or not p.is_file() or p.resolve() in [Path(c['output']).resolve(),checkpoint.resolve()]:raise ValueError('invalid source')
    with p.open('rb') as src:
     info=os.fstat(src.fileno());identity=f'{info.st_dev}:{info.st_ino}';old=state.get(identity,{})
     offset=old.get('offset',0) if old.get('identity')==identity else 0
     if type(offset) is not int or not 0<=offset<=info.st_size:offset=0
     src.seek(offset)
     while not stopping:
      begin=src.tell();line=src.readline(MAX+1)
      if not line:break
      if not line.endswith(b'\n'):
       if len(line)<=MAX:src.seek(begin);break
       # Overlong records are consumed to the newline, never forwarded.
       while line and not line.endswith(b'\n'):line=src.readline(MAX+1)
       rejected+=1
      else:
       try:record=normalize(line.decode());dest.write(json.dumps(record,separators=(',',':'))+'\n');dest.flush();os.fsync(dest.fileno());written+=1
       except (ValueError,UnicodeError):rejected+=1
      state[identity]={'identity':identity,'offset':src.tell()};atomic(checkpoint,state)
   if once:break
   time.sleep(.5)
 dest.close()
 return {'written':written,'rejected':rejected,'delivery':'at_least_once_local_bridge'}
if __name__=='__main__':
 try:
  p=argparse.ArgumentParser();p.add_argument('command',choices=['normalize','run']);p.add_argument('file');p.add_argument('--once',action='store_true');a=p.parse_args()
  if a.command=='normalize':
   with open(a.file) as f:
    for line in f:print(json.dumps(normalize(line),separators=(',',':')))
  else:print(json.dumps(run(a.file,a.once)))
 except (ValueError,KeyError,OSError) as e:print('Log bridge rejected input: '+type(e).__name__,file=sys.stderr);sys.exit(1)
