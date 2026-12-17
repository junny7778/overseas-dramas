#!/usr/bin/env python3
"""CMQ data-flow Receive -> TAT host lifecycle CLI -> confirmed success -> Delete."""
import argparse,base64,fcntl,hashlib,hmac,json,os,re,secrets,sys,time,urllib.parse
from pathlib import Path
from cloud import CloudFailure,Metadata,Tencent,http,endpoint
from deploy import private_file,atomic,Failure
from provision import private_dir
class CMQ:
 def __init__(self,config,provider):
  self.c=config;self.provider=provider;u=urllib.parse.urlsplit(config['queueEndpoint'])
  if u.scheme!='https' or not u.hostname or not re.fullmatch(r'[a-zA-Z0-9.-]+\.tencenttdmq\.com',u.hostname) or u.port or u.username or u.password or u.query or u.fragment or u.path not in ['','/']:raise CloudFailure('invalid_cmq_endpoint')
  self.host=u.hostname;self.url=endpoint('DRAMA_CMQ_ENDPOINT','https://'+self.host+'/v2/index.php')
  if not re.fullmatch(r'[A-Za-z][A-Za-z0-9-]{0,63}',config['queueName']):raise CloudFailure('invalid_queue_name')
 def call(self,action,params):
  c=self.provider();p={'Action':action,'Nonce':str(secrets.randbelow(2**31-1)+1),'Timestamp':str(int(time.time())),'SecretId':c['secretId'],'Token':c['token'],'SignatureMethod':'HmacSHA256','RequestClient':'drama-cvm-1','queueName':self.c['queueName'],**params}
  canonical='POST'+self.host+'/v2/index.php?'+'&'.join(k.replace('_','.')+'='+str(p[k]) for k in sorted(p))
  p['Signature']=base64.b64encode(hmac.new(c['secretKey'].encode(),canonical.encode(),hashlib.sha256).digest()).decode()
  try:r=json.loads(http(self.url,urllib.parse.urlencode(p).encode(),{'Host':self.host,'Content-Type':'application/x-www-form-urlencoded'}))
  except CloudFailure:raise
  except Exception:raise CloudFailure('invalid_cmq_response') from None
  if type(r.get('code'))is not int:raise CloudFailure('invalid_cmq_response')
  if r['code']!=0:raise CloudFailure('cmq_error_'+str(r['code']))
  return r

def script():
 # Only base64 is substituted. Hidden TAT parameter prevents event token in history.
 return """#!/bin/sh
set -eu
umask 077
python3 -B - <<'DRAMA_PY'
import base64,hashlib,json,os,subprocess,sys
from pathlib import Path
sys.path.insert(0,'/opt/drama-cvm')
from deploy import atomic
from provision import private_dir
e=base64.b64decode('{{tat-hidden:event}}',validate=True)
data=json.loads(e)
p=private_dir('/var/lib/drama/events')/(hashlib.sha256(e).hexdigest()+'.json')
atomic(p,data)
subprocess.run([sys.executable,'-B','/opt/drama-cvm/lifecycle.py','--config','/etc/drama/lifecycle.json','--event',str(p),'--state-dir','/var/lib/drama/lifecycle'],check=True)
DRAMA_PY
"""
class Bridge:
 def __init__(self,config,state):
  self.c=json.loads(private_file(config).read_text());self.dir=private_dir(state)
  self.lock=open(self.dir/'bridge.lock','a');os.chmod(self.dir/'bridge.lock',0o600);fcntl.flock(self.lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  if type(self.c.get('commandTimeout',840))is not int or not 60<=self.c.get('commandTimeout',840)<=7140:raise CloudFailure('invalid_command_timeout')
  self.provider=Metadata(self.c['camRole']).credentials;self.queue=CMQ(self.c,self.provider);self.tat=Tencent('tat','2020-10-28',self.c['region'],self.provider)
 def once(self):
  try:message=self.queue.call('ReceiveMessage',{'pollingWaitSeconds':0})
  except CloudFailure as e:
   if e.code=='cmq_error_7000':print('bridge=empty');return
   raise
  raw=message.get('msgBody');handle=message.get('receiptHandle')
  if not isinstance(raw,str) or len(raw.encode())>16384 or not isinstance(handle,str) or not handle:raise CloudFailure('invalid_queue_message')
  try:e=json.loads(raw)
  except Exception:raise CloudFailure('invalid_lifecycle_notification') from None
  if e.get('Service')!='Tencent Cloud Auto Scaling' or e.get('AutoScalingGroupId')!=self.c['autoScalingGroupId'] or e.get('LifecycleHookId') not in self.c['hookIds'] or not re.fullmatch(r'ins-[A-Za-z0-9]+',e.get('InstanceId','')):raise CloudFailure('untrusted_lifecycle_notification')
  key=hashlib.sha256(raw.encode()).hexdigest();path=self.dir/(key+'.json');record=json.loads(private_file(path).read_text()) if path.exists() else {'phase':'received'}
  def save(**values):record.update(values);record['lastHeartbeat']=time.time();atomic(path,record)
  if record['phase']!='delivered':
   if not record.get('invocationId'):
    save(phase='submitting')
    r=self.tat.call('RunCommand',{'Content':base64.b64encode(script().encode()).decode(),'CommandName':'drama-lifecycle','CommandType':'SHELL','InstanceIds':[e['InstanceId']],'Timeout':self.c.get('commandTimeout',840),'SaveCommand':False,'Username':'root','EnableParameter':True,'Parameters':json.dumps({'event':base64.b64encode(raw.encode()).decode()},separators=(',',':'))})
    if not re.fullmatch(r'inv-[A-Za-z0-9]+',r.get('InvocationId','')):raise CloudFailure('invalid_tat_invocation')
    save(phase='submitted',invocationId=r['InvocationId'])
   deadline=time.monotonic()+self.c.get('commandTimeout',840)
   while time.monotonic()<deadline:
    r=self.tat.call('DescribeInvocationTasks',{'Filters':[{'Name':'invocation-id','Values':[record['invocationId']]}],'HideOutput':True,'Limit':100})
    tasks=[t for t in r.get('InvocationTaskSet',[]) if t.get('InvocationId')==record['invocationId'] and t.get('InstanceId')==e['InstanceId']]
    if len(tasks)==1:
     task=tasks[0]
     if task.get('TaskStatus')=='SUCCESS' and type((task.get('TaskResult') or {}).get('ExitCode')) is int and task['TaskResult']['ExitCode']==0:save(phase='delivered');break
     if task.get('TaskStatus') in ['FAILED','TIMEOUT','CANCELLED','START_FAILED','TERMINATED','DELIVER_FAILED','TASK_TIMEOUT']:
      # Retry a FAILED invocation later using a new invocation and same remote event.
      save(phase='remote_failed',invocationId=None);raise CloudFailure('remote_lifecycle_failed')
    save();time.sleep(2)
   else:raise CloudFailure('tat_observation_timeout')
  # The latest receive handle is intentionally NOT persisted; redelivery supplies a new one.
  self.queue.call('DeleteMessage',{'receiptHandle':handle});save(phase='delivered',acknowledgedAt=time.time());print('bridge=delivered')

def main():
 p=argparse.ArgumentParser();p.add_argument('--config',required=True);p.add_argument('--state-dir',default='/var/lib/drama/bridge');p.add_argument('--once',action='store_true');a=p.parse_args()
 if os.geteuid()!=0:raise CloudFailure('root_required')
 bridge=Bridge(a.config,a.state_dir)
 while True:
  try:bridge.once()
  except Exception as e:
   print('bridge=retry_required '+(e.code if isinstance(e,CloudFailure) else type(e).__name__),file=sys.stderr)
   if a.once:raise
  if a.once:break
  time.sleep(2)
if __name__=='__main__':
 try:main()
 except Exception as e:print('bridge failed: '+(str(e) if isinstance(e,(CloudFailure,Failure)) else type(e).__name__),file=sys.stderr);sys.exit(1)
