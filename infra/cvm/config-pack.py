#!/usr/bin/env python3
"""Root-only plaintext files -> real KMS Encrypt chunks -> atomic encrypted manifest."""
import argparse,base64,fcntl,hashlib,json,os,re,sys,time
from pathlib import Path
from cloud import CloudFailure,Metadata,Tencent
from deploy import private_file,atomic,Failure,IMAGE
from provision import private_dir,dotenv

def main():
 p=argparse.ArgumentParser();p.add_argument('--config',required=True);p.add_argument('--output',required=True);a=p.parse_args()
 if os.geteuid()!=0:raise CloudFailure('root_required')
 c=json.loads(private_file(a.config).read_text());out=Path(a.output)
 if not out.is_absolute() or out.is_symlink():raise CloudFailure('invalid_output_path')
 private_dir(out.parent)
 if out.exists():private_file(out)
 if c.get('role') not in ['app','worker'] or not re.fullmatch(r'[a-z]+-[a-z]+(?:-[a-z]+)?',c.get('region','')) or not isinstance(c.get('keyId'),str) or not c['keyId']:raise CloudFailure('invalid_pack_configuration')
 expected={'runtime.env','desired-release.json'}|({'clb.json'} if c['role']=='app' else set())
 if not isinstance(c.get('files'),dict) or set(c['files'])!=expected:raise CloudFailure('invalid_pack_files')
 context=c.get('encryptionContext',{})
 if not isinstance(context,dict) or not all(isinstance(k,str) and isinstance(v,str) for k,v in context.items()):raise CloudFailure('invalid_encryption_context')
 data={name:private_file(path).read_bytes() for name,path in c['files'].items()}
 values=dotenv(data['runtime.env'])
 if c['role']=='app' and not values.get('TRUSTED_PROXY_CIDRS'):raise CloudFailure('trusted_proxy_cidrs_required')
 release=json.loads(data['desired-release.json'])
 if set(release)!={'image'} or not IMAGE.fullmatch(release['image']):raise CloudFailure('invalid_release_image')
 provider=Metadata(c['camRole']).credentials;kms=Tencent('kms','2019-01-18',c['region'],provider)
 result={k:c[k] for k in ['role','region','camRole']};result['camRole']=c.get('hostCamRole',c['camRole']);Metadata(result['camRole']);result['files']=[]
 with open(out.parent/'config-pack.lock','a') as lock:
  os.chmod(out.parent/'config-pack.lock',0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  for name,plaintext in data.items():
   if not 1<=len(plaintext)<=131072:raise CloudFailure('invalid_file_size')
   chunks=[]
   for index,start in enumerate(range(0,len(plaintext),4096)):
    aad={**context,'file':name,'chunk':str(index)};encoded=json.dumps(aad,separators=(',',':'),ensure_ascii=False)
    if len(encoded.encode())>1024:raise CloudFailure('encryption_context_too_large')
    for attempt in range(3):
     try:r=kms.call('Encrypt',{'KeyId':c['keyId'],'Plaintext':base64.b64encode(plaintext[start:start+4096]).decode(),'EncryptionContext':encoded});break
     except CloudFailure as e:
      if attempt==2 or e.code not in ['transport_failed','InternalError','RequestLimitExceeded']:raise
      time.sleep(attempt+1)
    if r.get('KeyId')!=c['keyId'] or not isinstance(r.get('CiphertextBlob'),str) or not r['CiphertextBlob']:raise CloudFailure('invalid_kms_ciphertext')
    chunks.append({'ciphertextBlob':r['CiphertextBlob'],'encryptionContext':aad,'keyId':r['KeyId']})
   result['files'].append({'name':name,'sha256':hashlib.sha256(plaintext).hexdigest(),'chunks':chunks})
  atomic(out,result)
 print('config-pack=committed')
if __name__=='__main__':
 try:main()
 except Exception as e:print('config-pack failed: '+(str(e) if isinstance(e,(CloudFailure,Failure)) else type(e).__name__),file=sys.stderr);sys.exit(1)
