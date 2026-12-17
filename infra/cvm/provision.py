#!/usr/bin/env python3
"""CAM -> KMS -> validated immutable generation -> single atomic current symlink."""
import argparse,base64,fcntl,hashlib,json,os,re,shutil,sys,tempfile,time,urllib.parse
from pathlib import Path
from cloud import CloudFailure,Metadata,Tencent
from deploy import private_file,atomic,IMAGE,Failure

def private_dir(path):
 p=Path(path)
 if not p.is_absolute() or p.is_symlink():raise CloudFailure('invalid_private_directory')
 p.mkdir(mode=0o700,parents=True,exist_ok=True)
 if p.stat().st_uid!=0 or p.stat().st_mode&0o777!=0o700:raise CloudFailure('private_directory_requires_root_0700')
 return p

def dotenv(data):
 text=data.decode('utf-8');values={}
 if '\x00' in text:raise CloudFailure('invalid_runtime_env')
 for line in text.splitlines():
  if not line.strip() or line.startswith('#'):continue
  match=re.fullmatch(r'([A-Z][A-Z0-9_]*)=(.*)',line)
  if not match or match[1] in values:raise CloudFailure('invalid_runtime_env')
  values[match[1]]=match[2]
 if values.get('DEV_ADAPTERS')!='false' or values.get('NODE_ENV')!='production' or values.get('ENFORCE_DOMAIN_DB')!='true':raise CloudFailure('unsafe_production_env')
 if any(k in values for k in ['DRAMA_DOCKER_BIN','DRAMA_HEALTH_HOOK','DRAMA_CLB_HOOK']):raise CloudFailure('executor_in_runtime_env')
 # Mirrors structural requirements in apps/server/src/core.ts and platform/startup.ts.
 if any('MAINTENANCE' in key for key in values):raise CloudFailure('maintenance_credentials_forbidden')
 urls={'MYSQL_URL':['mysql'],'REDIS_URL':['redis','rediss'],'CLICKHOUSE_URL':['http','https'],'PUBLIC_API_URL':['https']}
 for name in ['identity','assets','catalog','engagement','admin','job','analytics']:urls['MYSQL_'+name.upper()+'_URL']=['mysql']
 for key,schemes in urls.items():
  try:
   u=urllib.parse.urlsplit(values.get(key,''));valid=u.scheme in schemes and bool(u.hostname) and not u.fragment
   if key.startswith('MYSQL'):valid=valid and bool(u.username) and bool(u.path.strip('/'))
  except ValueError:valid=False
  if not valid:raise CloudFailure('invalid_required_url_'+key)
 phone=values.get('PHONE_KEY',values.get('PHONE_ENCRYPTION_KEY',''))
 if not re.fullmatch(r'[a-fA-F0-9]{64}',phone):raise CloudFailure('invalid_phone_encryption_key')
 for key in ['PHONE_HASH_KEY','CDN_SIGNING_KEY']:
  if len(values.get(key,''))<32 or 'development' in values[key]:raise CloudFailure('invalid_signing_key_'+key)
 origins=values.get('ADMIN_ORIGINS','').split(',')
 if not origins or any(not re.fullmatch(r'https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?',origin) for origin in origins):raise CloudFailure('invalid_admin_origins')
 return values

def prepare(config,output):
 c=json.loads(private_file(config).read_text());out=private_dir(output)
 if c.get('role') not in ['app','worker'] or not re.fullmatch(r'[a-z]+-[a-z]+(?:-[a-z]+)?',c.get('region','')):raise CloudFailure('invalid_host_configuration')
 metadata=Metadata(c['camRole']);instance=metadata.get('instance-id');region=metadata.get('placement/region')
 if not re.fullmatch(r'ins-[A-Za-z0-9]+',instance) or region!=c['region']:raise CloudFailure('metadata_identity_mismatch')
 credentials=metadata.credentials();kms=Tencent('kms','2019-01-18',region,metadata.credentials)
 files=c.get('files')
 if not isinstance(files,list) or not 2<=len(files)<=3:raise CloudFailure('invalid_file_manifest')
 decoded={}
 for f in files:
  if f.get('name') not in ['runtime.env','desired-release.json','clb.json'] or f['name'] in decoded:raise CloudFailure('invalid_manifest_filename')
  chunks=f.get('chunks')
  if not isinstance(chunks,list) or not 1<=len(chunks)<=32:raise CloudFailure('invalid_ciphertext_chunks')
  data=b''
  for chunk in chunks:
   if not isinstance(chunk.get('ciphertextBlob'),str) or not 1<=len(chunk['ciphertextBlob'])<=32768:raise CloudFailure('invalid_ciphertext')
   context=chunk.get('encryptionContext',{})
   if not isinstance(context,dict) or not all(isinstance(k,str) and isinstance(v,str) for k,v in context.items()):raise CloudFailure('invalid_encryption_context')
   encoded=json.dumps(context,separators=(',',':'),ensure_ascii=False)
   if len(encoded.encode())>1024:raise CloudFailure('encryption_context_too_large')
   for attempt in range(3):
    try:
     r=kms.call('Decrypt',{'CiphertextBlob':chunk['ciphertextBlob'],'EncryptionContext':encoded});break
    except CloudFailure as error:
     if attempt==2 or error.code not in ['transport_failed','InternalError','RequestLimitExceeded']:raise
     time.sleep(attempt+1)
   if chunk.get('keyId') and r.get('KeyId')!=chunk['keyId']:raise CloudFailure('kms_key_mismatch')
   try:data+=base64.b64decode(r['Plaintext'],validate=True)
   except Exception:raise CloudFailure('invalid_kms_plaintext') from None
   if len(data)>131072:raise CloudFailure('configuration_too_large')
  if not isinstance(f.get('sha256'),str) or not re.fullmatch(r'[a-f0-9]{64}',f['sha256']) or hashlib.sha256(data).hexdigest()!=f['sha256']:raise CloudFailure('plaintext_digest_mismatch')
  decoded[f['name']]=data
 required={'runtime.env','desired-release.json'}|({'clb.json'} if c['role']=='app' else set())
 if set(decoded)!=required:raise CloudFailure('missing_configuration_file')
 env=dotenv(decoded['runtime.env']);release=json.loads(decoded['desired-release.json'])
 previous=out/'current'/'runtime.env'
 if (out/'current').exists() or (out/'current').is_symlink():
  old=dotenv(private_file(previous).read_bytes())
  old_phone=old.get('PHONE_KEY',old.get('PHONE_ENCRYPTION_KEY'))
  new_phone=env.get('PHONE_KEY',env.get('PHONE_ENCRYPTION_KEY'))
  if old_phone!=new_phone or old['PHONE_HASH_KEY']!=env['PHONE_HASH_KEY']:raise CloudFailure('persistent_data_key_change_requires_migration')
 if not isinstance(release,dict) or set(release)!={'image'} or not IMAGE.fullmatch(release['image']):raise CloudFailure('invalid_release_image')
 if c['role']=='app' and not env.get('TRUSTED_PROXY_CIDRS'):raise CloudFailure('trusted_proxy_cidrs_required')
 # CIDR validation is independent of application config parsing.
 if env.get('TRUSTED_PROXY_CIDRS'):
  import ipaddress
  for cidr in env['TRUSTED_PROXY_CIDRS'].split(','):
   try:network=ipaddress.ip_network(cidr.strip(),strict=False)
   except ValueError:raise CloudFailure('invalid_proxy_cidr') from None
   if network.prefixlen==0:raise CloudFailure('unsafe_proxy_cidr')
 clb=json.loads(decoded['clb.json']) if c['role']=='app' else None
 if clb:
  if clb.get('region')!=region:raise CloudFailure('clb_region_mismatch')
  clb['instanceId']=instance;clb['camRole']=c['camRole']
 # Validate everything in a staging generation before touching current.
 generation=Path(tempfile.mkdtemp(prefix='generation-',dir=out));os.chmod(generation,0o700)
 switched=False;old_pointer=None
 try:
  for name,data in decoded.items():
   with open(generation/name,'wb',opener=lambda p,f:os.open(p,f,0o600)) as target:target.write(data);target.flush();os.fsync(target.fileno())
  atomic(generation/'tencentcloud.json',credentials)
  if clb:
   clb['credentialsFile']=str(generation/'tencentcloud.json');atomic(generation/'clb.json',clb)
   import importlib.util
   spec=importlib.util.spec_from_file_location('clb',Path(__file__).with_name('clb-hook.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
   module.checked(generation/'clb.json')
  atomic(generation/'manifest.json',{'instanceId':instance,'role':c['role'],'createdAt':int(time.time()),'credentialExpiresAt':credentials['expiresAt'],'image':release['image']})
  fd=os.open(generation,os.O_DIRECTORY);os.fsync(fd);os.close(fd)
  pointer=out/'current';temp=out/'.current-next'
  if pointer.is_symlink():old_pointer=os.readlink(pointer)
  if pointer.exists() and not pointer.is_symlink():raise CloudFailure('current_must_be_managed_symlink')
  if temp.exists() or temp.is_symlink():temp.unlink()
  temp.symlink_to(generation.name);os.replace(temp,pointer);switched=True
  fd=os.open(out,os.O_DIRECTORY);os.fsync(fd);os.close(fd)
  return generation
 except BaseException:
  if switched:
   try:
    rollback=out/'.current-rollback'
    if rollback.exists() or rollback.is_symlink():rollback.unlink()
    if old_pointer is None:(out/'current').unlink()
    else:rollback.symlink_to(old_pointer);os.replace(rollback,out/'current')
   except Exception:raise CloudFailure('configuration_recovery_required') from None
  shutil.rmtree(generation);raise

def main():
 p=argparse.ArgumentParser();p.add_argument('--config',required=True);p.add_argument('--output-dir',default='/etc/drama/provisioned');a=p.parse_args()
 if os.geteuid()!=0:raise CloudFailure('root_required')
 out=private_dir(a.output_dir)
 with open(out/'provision.lock','a') as lock:
  os.chmod(out/'provision.lock',0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  prepare(a.config,out)
 print('provision=committed')
if __name__=='__main__':
 try:main()
 except Exception as e:print('provision failed: '+(str(e) if isinstance(e,(CloudFailure,Failure)) else type(e).__name__),file=sys.stderr);sys.exit(1)
