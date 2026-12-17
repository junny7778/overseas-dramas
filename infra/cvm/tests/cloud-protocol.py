#!/usr/bin/env python3
"""Real CLI + loopback HTTP protocol evidence; no Tencent resources touched."""
import base64,datetime,hashlib,hmac,http.server,json,os,subprocess,sys,tempfile,threading,time,unittest,urllib.parse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
SECRET='qa-temporary-secret-never-print';TOKEN='qa-sts-token-never-print';ID='qa-id'
class Server(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def send(self,value):
  data=value if isinstance(value,bytes) else json.dumps(value).encode();self.send_response(200);self.end_headers();self.wfile.write(data)
 def do_GET(self):
  mapping={'instance-id':b'ins-test','placement/region':b'ap-guangzhou','as-group-id':b'asg-test'};key=self.path.removeprefix('/latest/meta-data/')
  if key.startswith('cam/security-credentials/'):
   self.send({'Code':'Success','TmpSecretId':ID,'TmpSecretKey':SECRET,'Token':TOKEN,'ExpiredTime':int(time.time())+(30 if self.server.expired else 3600)});return
  self.send(mapping[key])
 def do_POST(self):
  body=self.rfile.read(int(self.headers['Content-Length']))
  if self.headers['Content-Type']=='application/x-www-form-urlencoded':
   p={k:v[0] for k,v in urllib.parse.parse_qs(body.decode()).items()};signature=p.pop('Signature');canonical='POST'+self.headers['Host']+'/v2/index.php?'+'&'.join(k.replace('_','.')+'='+p[k] for k in sorted(p))
   assert signature==base64.b64encode(hmac.new(SECRET.encode(),canonical.encode(),hashlib.sha256).digest()).decode();assert p['Token']==TOKEN
   if p['Action']=='ReceiveMessage':self.send({'code':0,'msgBody':self.server.queuebody,'msgId':'msg-test','receiptHandle':'latest-handle'});return
   assert p['Action']=='DeleteMessage' and p['receiptHandle']=='latest-handle';self.server.acked=True;self.send({'code':0});return
  action=self.headers['X-TC-Action'];host=self.headers['Host'];service=host.split('.')[0];stamp=self.headers['X-TC-Timestamp'];date=datetime.datetime.fromtimestamp(int(stamp),datetime.timezone.utc).strftime('%Y-%m-%d')
  canonical='POST\n/\n\ncontent-type:application/json; charset=utf-8\nhost:'+host+'\n\ncontent-type;host\n'+hashlib.sha256(body).hexdigest();scope=date+'/'+service+'/tc3_request';text='TC3-HMAC-SHA256\n'+stamp+'\n'+scope+'\n'+hashlib.sha256(canonical.encode()).hexdigest()
  key=('TC3'+SECRET).encode()
  for part in [date,service,'tc3_request']:key=hmac.new(key,part.encode(),hashlib.sha256).digest()
  sig=hmac.new(key,text.encode(),hashlib.sha256).hexdigest()
  assert self.headers['Authorization']=='TC3-HMAC-SHA256 Credential='+ID+'/'+scope+', SignedHeaders=content-type;host, Signature='+sig
  assert self.headers['X-TC-Token']==TOKEN
  p=json.loads(body);self.server.calls.append((action,p));result={'RequestId':'req-test'}
  if action=='Encrypt':
   decoded=base64.b64decode(p['Plaintext'],validate=True);assert len(decoded)<=4096;key='encrypted-'+str(len(self.server.files));self.server.files[key]=decoded;result.update({'KeyId':p['KeyId'],'CiphertextBlob':key})
  elif action=='Decrypt':
   if self.server.badkms:result['Error']={'Code':'UnauthorizedOperation','Message':SECRET}
   else:result.update({'KeyId':'key-test','Plaintext':base64.b64encode(self.server.files[p['CiphertextBlob']]).decode()})
  elif action=='CompleteLifecycleAction':self.server.completed.append(p)
  elif action=='DescribeAutoScalingActivities':result['ActivitySet']=[]
  elif action=='RunCommand':
   assert p['EnableParameter'] is True and p['Username']=='root';script=base64.b64decode(p['Content']).decode();event=json.loads(p['Parameters'])['event'];assert '{{tat-hidden:event}}' in script
   script=script.replace('{{tat-hidden:event}}',event);self.server.remote=subprocess.Popen(['/bin/sh'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=self.server.testenv);self.server.remote.stdin.write(script.encode());self.server.remote.stdin.close();result['InvocationId']='inv-test'
  elif action=='DescribeInvocationTasks':
   process=self.server.remote;code=process.poll();result['InvocationTaskSet']=[{'InvocationId':'inv-test','InstanceId':'ins-test','TaskStatus':'RUNNING' if code is None else ('SUCCESS' if code==0 else 'FAILED'),'TaskResult':{'ExitCode':code}}]
  self.send({'Response':result})
class Protocol(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  assert os.geteuid()==0,'test in root Linux container; no permission bypass'
  cls.server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Server);threading.Thread(target=cls.server.serve_forever,daemon=True).start()
 @classmethod
 def tearDownClass(cls):cls.server.shutdown()
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.dir=Path(self.tmp.name);self.server.calls=[];self.server.completed=[];self.server.badkms=False;self.server.expired=False
  endpoint='http://127.0.0.1:'+str(self.server.server_port)
  self.env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','DRAMA_METADATA_ENDPOINT':endpoint+'/latest/meta-data/','DRAMA_KMS_ENDPOINT':endpoint+'/','DRAMA_AS_ENDPOINT':endpoint+'/','DRAMA_CLB_ENDPOINT':endpoint+'/'}
  self.server.files={'env':b'NODE_ENV=production\nDEV_ADAPTERS=false\nENFORCE_DOMAIN_DB=true\nMYSQL_URL=mysql://job:fixture@db/drama\nTRUSTED_PROXY_CIDRS=172.17.0.1/32\nREDIS_URL=redis://redis:6379\nCLICKHOUSE_URL=https://clickhouse.example\nPUBLIC_API_URL=https://api.example\nADMIN_ORIGINS=https://admin.example\nPHONE_KEY=1111111111111111111111111111111111111111111111111111111111111111\nPHONE_HASH_KEY=22222222222222222222222222222222\nCDN_SIGNING_KEY=33333333333333333333333333333333\n' + ''.join('MYSQL_'+n.upper()+'_URL=mysql://'+n+':fixture@db/drama\n' for n in ['identity','assets','catalog','engagement','admin','job','analytics']).encode(),'release':json.dumps({'image':'registry/drama@sha256:'+'a'*64}).encode(),'clb':json.dumps({'region':'ap-guangzhou','loadBalancerId':'lb-test','instanceId':'ins-ignored','drainSeconds':30,'targets':[{'listenerId':'lbl-api','locationId':'loc-api','port':8080},{'listenerId':'lbl-api','locationId':'loc-ingest','port':8081}]}).encode()}
  files=[{'name':name,'sha256':hashlib.sha256(self.server.files[key]).hexdigest(),'chunks':[{'ciphertextBlob':key,'keyId':'key-test','encryptionContext':{'purpose':name}}]} for name,key in [('runtime.env','env'),('desired-release.json','release'),('clb.json','clb')]]
  self.manifest=self.write('provision.json',{'role':'app','region':'ap-guangzhou','camRole':'drama-test','files':files})
  self.out=self.dir/'config';self.state=self.dir/'release-state';self.life=self.dir/'lifecycle-state';self.log=self.dir/'executor.log'
  # Executors are substituted, cloud transport remains real HTTP and independently verifies TC3.
  for name in ['docker','clb','health']:
   path=self.dir/name;path.write_text('#!/usr/bin/env python3\nimport os,sys\nwith open('+repr(str(self.log)) +',"a") as f:f.write('+repr(name+' ')+ '+" ".join(sys.argv[1:])+"\\n")\n');path.chmod(0o700)
   self.env[{'docker':'DRAMA_DOCKER_BIN','clb':'DRAMA_CLB_HOOK','health':'DRAMA_HEALTH_HOOK'}[name]]=str(path)
  self.lconfig=self.write('lifecycle.json',{'region':'ap-guangzhou','camRole':'drama-test','autoScalingGroupId':'asg-test','launchHookId':'ash-launch','terminateHookId':'ash-end','heartbeatTimeout':900,'provisionConfig':str(self.manifest),'provisionDir':str(self.out),'releaseState':str(self.state)})
 def tearDown(self):self.tmp.cleanup()
 def write(self,name,data):
  p=self.dir/name;p.write_text(json.dumps(data));p.chmod(0o600);return p
 def cli(self,name,*args,ok=True):
  r=subprocess.run([sys.executable,'-B',str(ROOT/name),*map(str,args)],env=self.env,capture_output=True,text=True,timeout=45)
  assert SECRET not in r.stdout+r.stderr and TOKEN not in r.stdout+r.stderr
  if ok:self.assertEqual(r.returncode,0,r.stderr)
  else:self.assertNotEqual(r.returncode,0)
  return r
 def provision(self,ok=True):return self.cli('provision.py','--config',self.manifest,'--output-dir',self.out,ok=ok)
 def event(self,transition='INSTANCE_LAUNCHING',token='abcdefgh-test',when=None):
  return self.write('event.json',{'Service':'Tencent Cloud Auto Scaling','Time':when or datetime.datetime.now(datetime.timezone.utc).isoformat(),'ActivityId':'asa-test','AutoScalingGroupId':'asg-test','LifecycleHookId':'ash-launch' if transition=='INSTANCE_LAUNCHING' else 'ash-end','InstanceId':'ins-test','LifecycleActionToken':token,'LifecycleTransition':transition})
 def lifecycle(self,event,ok=True):return self.cli('lifecycle.py','--config',self.lconfig,'--event',event,'--state-dir',self.life,ok=ok)
 def test_01_atomic_generation_and_failed_rotation(self):
  self.provision();old=os.readlink(self.out/'current');self.assertEqual((self.out/'current/runtime.env').stat().st_mode&0o777,0o600)
  self.assertEqual(json.loads((self.out/'current/clb.json').read_text())['instanceId'],'ins-test')
  self.server.badkms=True;self.provision(False);self.assertEqual(os.readlink(self.out/'current'),old)
  self.server.badkms=False;self.provision();self.assertNotEqual(os.readlink(self.out/'current'),old);self.assertTrue((self.out/old).is_dir())
 def test_02_expired_metadata_never_decrypts(self):
  self.server.expired=True;self.provision(False);self.assertFalse(self.server.calls);self.assertFalse((self.out/'current').exists())
 def test_03_digest_error_preserves_old(self):
  self.provision();old=os.readlink(self.out/'current');self.server.files['env']+=b'EXTRA=value\n';self.provision(False);self.assertEqual(os.readlink(self.out/'current'),old)
 def test_04_launch_complete_and_duplicate(self):
  e=self.event();self.lifecycle(e);calls=len(self.server.completed);lines=self.log.read_text();self.lifecycle(e)
  self.assertEqual(calls,1);self.assertEqual(len(self.server.completed),1);self.assertEqual(lines,self.log.read_text())
  record=json.loads(next(self.life.glob('*.json')).read_text());self.assertEqual(record['phase'],'completed');self.assertGreater(record['lastHeartbeat'],record['startedAt'])
 def test_05_termination_order(self):
  self.lifecycle(self.event());self.log.write_text('');self.lifecycle(self.event('INSTANCE_TERMINATING','terminate-token'))
  lines=self.log.read_text();self.assertLess(lines.index('check-capacity'),lines.index('detach'));self.assertLess(lines.index('detach'),lines.index('stop'))
  self.assertEqual(self.server.completed[-1]['LifecycleActionResult'],'CONTINUE')
 def test_06_expired_lifecycle_disables_without_complete(self):
  past=(datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(hours=1)).isoformat();self.lifecycle(self.event(when=past),False)
  self.assertFalse(self.server.completed);self.assertTrue(any(a=='DisableAutoScalingGroup' for a,p in self.server.calls))
 def test_08_bridge_actual_remote_script(self):
  # All paths below exist solely inside the isolated Linux test container.
  opt=Path('/opt/drama-cvm')
  if not opt.exists():opt.symlink_to(ROOT)
  etc=Path('/etc/drama');etc.mkdir(mode=0o700,exist_ok=True);target=etc/'lifecycle.json';target.write_bytes(self.lconfig.read_bytes());target.chmod(0o600)
  self.server.queuebody=self.event().read_text();self.server.acked=False;self.server.testenv=self.env
  port=self.server.server_port;self.env.update({'DRAMA_CMQ_ENDPOINT':f'http://127.0.0.1:{port}/v2/index.php','DRAMA_TAT_ENDPOINT':f'http://127.0.0.1:{port}/'})
  self.server.testenv=self.env
  config=self.write('bridge.json',{'region':'ap-guangzhou','camRole':'drama-controller','autoScalingGroupId':'asg-test','hookIds':['ash-launch','ash-end'],'queueEndpoint':'https://cmq-gz.publicTEST.tencenttdmq.com','queueName':'drama-life','commandTimeout':60})
  self.cli('notification-bridge.py','--config',config,'--state-dir',self.dir/'bridge','--once');self.assertTrue(self.server.acked);self.assertEqual(self.server.remote.returncode,0)
  count=len([1 for a,p in self.server.calls if a=='RunCommand']);self.cli('notification-bridge.py','--config',config,'--state-dir',self.dir/'bridge','--once');self.assertEqual(count,len([1 for a,p in self.server.calls if a=='RunCommand']))
 def test_09_pack_encrypt_decrypt_roundtrip(self):
  self.server.files['env']+=b'#'+b'x'*6000+b'\n'
  names={'runtime.env':'env','desired-release.json':'release','clb.json':'clb'};files={}
  for name,key in names.items():
   p=self.dir/name;p.write_bytes(self.server.files[key]);p.chmod(0o600);files[name]=str(p)
  config=self.write('pack.json',{'role':'app','region':'ap-guangzhou','camRole':'drama-pack','hostCamRole':'drama-host','keyId':'key-test','encryptionContext':{'stage':'test'},'files':files})
  packed=self.dir/'packed.json';self.cli('config-pack.py','--config',config,'--output',packed);self.manifest=packed;self.provision()
  self.assertEqual((self.out/'current/runtime.env').read_bytes(),self.server.files['env']);self.assertEqual(packed.stat().st_mode&0o777,0o600);manifest=json.loads(packed.read_text());self.assertEqual(manifest['camRole'],'drama-host');self.assertGreater(len(manifest['files'][0]['chunks']),1)
 def test_10_persistent_data_key_rotation_blocked(self):
  self.provision();old=os.readlink(self.out/'current');data=json.loads(self.manifest.read_text());original=self.server.files['env']
  for before,after in [(b'PHONE_KEY='+b'1'*64,b'PHONE_KEY='+b'4'*64),(b'PHONE_HASH_KEY='+b'2'*32,b'PHONE_HASH_KEY='+b'5'*32)]:
   self.server.files['env']=original.replace(before,after);data['files'][0]['sha256']=hashlib.sha256(self.server.files['env']).hexdigest();self.manifest=self.write('provision.json',data)
   r=self.provision(False);self.assertIn('persistent_data_key_change_requires_migration',r.stderr);self.assertEqual(os.readlink(self.out/'current'),old)
  self.server.files['env']=original.replace(b'PHONE_KEY=',b'PHONE_ENCRYPTION_KEY=');data['files'][0]['sha256']=hashlib.sha256(self.server.files['env']).hexdigest();self.manifest=self.write('provision.json',data);self.provision();self.assertNotEqual(os.readlink(self.out/'current'),old)
 def test_07_wrong_instance_never_provisions(self):
  p=self.event();data=json.loads(p.read_text());data['InstanceId']='ins-other';p=self.write('event.json',data);self.lifecycle(p,False);self.assertFalse(self.server.calls)
if __name__=='__main__':unittest.main(verbosity=2)
