#!/usr/bin/env python3
"""Bounded AS notification handler; durable phases and explicit cloud completion."""
import argparse,datetime,fcntl,hashlib,json,os,re,signal,subprocess,sys,time
from pathlib import Path
from cloud import CloudFailure,Metadata,Tencent
from deploy import private_file,atomic,Failure,Driver
from provision import private_dir
ROOT=Path(__file__).resolve().parent
class Lifecycle:
 def __init__(self,config,event,state):
  self.c=json.loads(private_file(config).read_text());self.e=json.loads(private_file(event).read_text());self.dir=private_dir(state)
  self.lock=open(self.dir/'lifecycle.lock','a');os.chmod(self.dir/'lifecycle.lock',0o600);fcntl.flock(self.lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
  self.metadata=Metadata(self.c['camRole']);self.api=Tencent('as','2018-04-19',self.c['region'],self.metadata.credentials)
  e=self.e;c=self.c
  for key,prefix in [('InstanceId','ins-'),('AutoScalingGroupId','asg-'),('LifecycleHookId','ash-'),('ActivityId','asa-')]:
   if not re.fullmatch(prefix+'[A-Za-z0-9]+',e.get(key,'')):raise CloudFailure('invalid_lifecycle_event')
  if e.get('Service')!='Tencent Cloud Auto Scaling' or e.get('LifecycleTransition') not in ['INSTANCE_LAUNCHING','INSTANCE_TERMINATING']:raise CloudFailure('invalid_lifecycle_event')
  if not isinstance(e.get('LifecycleActionToken'),str) or not re.fullmatch(r'[A-Za-z0-9-]{8,128}',e['LifecycleActionToken']):raise CloudFailure('invalid_lifecycle_token')
  if e['InstanceId']!=self.metadata.get('instance-id') or e['AutoScalingGroupId']!=self.metadata.get('as-group-id') or c['region']!=self.metadata.get('placement/region') or e['AutoScalingGroupId']!=c['autoScalingGroupId']:raise CloudFailure('lifecycle_identity_mismatch')
  expected=c['launchHookId'] if e['LifecycleTransition']=='INSTANCE_LAUNCHING' else c['terminateHookId']
  if e['LifecycleHookId']!=expected:raise CloudFailure('lifecycle_hook_mismatch')
  timeout=c.get('heartbeatTimeout',900)
  if type(timeout)is not int or not 300<=timeout<=7200:raise CloudFailure('invalid_heartbeat_timeout')
  try:
   parsed=datetime.datetime.fromisoformat(e['Time'].replace('Z','+00:00'))
   if parsed.tzinfo is None:raise ValueError()
   started=parsed.timestamp()
  except Exception:raise CloudFailure('invalid_event_time') from None
  if started>time.time()+30:raise CloudFailure('event_from_future')
  self.deadline=started+timeout-30
  self.path=self.dir/(hashlib.sha256((e['LifecycleHookId']+':'+e['LifecycleActionToken']).encode()).hexdigest()+'.json')
  self.record=json.loads(private_file(self.path).read_text()) if self.path.exists() else {'phase':'pending','eventHash':hashlib.sha256(json.dumps(e,sort_keys=True).encode()).hexdigest(),'startedAt':started}
  if self.record['eventHash']!=hashlib.sha256(json.dumps(e,sort_keys=True).encode()).hexdigest():raise CloudFailure('conflicting_lifecycle_replay')
  self.child=None
 def save(self,phase=None,**values):
  self.record.update(values);self.record['lastHeartbeat']=time.time()
  if phase:self.record['phase']=phase
  atomic(self.path,self.record)
 def guard(self):
  if time.time()>=self.deadline:raise CloudFailure('lifecycle_deadline_exceeded')
 def command(self,argv):
  self.guard()
  # Captured output never enters lifecycle logs: may include database/vendor secrets.
  import tempfile
  with tempfile.TemporaryFile() as capture:
   def parent_death():
    import ctypes
    libc=ctypes.CDLL(None);libc.prctl(1,signal.SIGTERM)
    if os.getppid()==1:os.kill(os.getpid(),signal.SIGTERM)
   self.child=subprocess.Popen(argv,stdin=subprocess.DEVNULL,stdout=capture,stderr=capture,start_new_session=True,preexec_fn=parent_death)
   try:
    while self.child.poll() is None:
     self.guard();self.save();time.sleep(1)
    if self.child.returncode:raise CloudFailure('lifecycle_executor_failed')
   finally:
    if self.child.poll() is None:
     os.killpg(self.child.pid,signal.SIGTERM)
     try:self.child.wait(timeout=10)
     except subprocess.TimeoutExpired:os.killpg(self.child.pid,signal.SIGKILL);self.child.wait()
    self.child=None
 def cloud_retry(self,action,payload):
  last=None
  for attempt in range(3):
   self.guard();self.save()
   try:return self.api.call(action,payload)
   except CloudFailure as e:
    last=e
    if e.code not in ['transport_failed','InternalError','RequestLimitExceeded','RequestLimitExceeded.GlobalRegionUinLimitExceeded']:raise
    time.sleep(attempt+1)
  raise last
 def complete(self,result):
  # Persist intent BEFORE API: a lost response must never cause workload reexecution.
  self.save('completion_pending',result=result)
  try:self.cloud_retry('CompleteLifecycleAction',{'LifecycleHookId':self.e['LifecycleHookId'],'LifecycleActionToken':self.e['LifecycleActionToken'],'LifecycleActionResult':result})
  except CloudFailure as error:
   if error.code!='ResourceUnavailable.LifecycleActionResultHasSet':raise
   # Same token may have been completed by someone else: only accept proven result.
   response=self.cloud_retry('DescribeAutoScalingActivities',{'ActivityIds':[self.e['ActivityId']]})
   proven=False
   for activity in response.get('ActivitySet',[]):
    if activity.get('ActivityId')!=self.e['ActivityId'] or activity.get('AutoScalingGroupId')!=self.e['AutoScalingGroupId']:continue
    for item in activity.get('LifecycleActionResultSet') or []:
     if item.get('LifecycleHookId')==self.e['LifecycleHookId'] and item.get('InstanceId')==self.e['InstanceId'] and item.get('LifecycleActionResult')==result and item.get('ResultReason')=='CALL_INTERFACE':proven=True
   if not proven:raise CloudFailure('completion_result_unconfirmed')
  self.save('completed')
 def protect(self,error):
  self.save(failure=error.code if isinstance(error,CloudFailure) else type(error).__name__)
  # Disabling prevents FUTURE automatic scale-ins, not the already pending expiry.
  try:
   self.api.call('DisableAutoScalingGroup',{'AutoScalingGroupId':self.e['AutoScalingGroupId']});self.save(protection='asg_disabled')
  except Exception:self.save(protection='disable_failed')
  print('lifecycle=RECOVERY_REQUIRED; inspect secured state and ASG; pending termination can still expire',file=sys.stderr)
 def run(self):
  phase=self.record['phase']
  if phase=='completed':print('lifecycle=already_completed');return
  try:
   if phase=='completion_pending':self.complete(self.record['result']);print('lifecycle=completed');return
   self.guard()
   if self.e['LifecycleTransition']=='INSTANCE_LAUNCHING':
    if phase=='pending':
     self.save('provisioning');self.command([sys.executable,'-B',str(ROOT/'provision.py'),'--config',self.c['provisionConfig'],'--output-dir',self.c.get('provisionDir','/etc/drama/provisioned')]);self.save('provisioned')
    elif phase=='provisioning':
     self.command([sys.executable,'-B',str(ROOT/'provision.py'),'--config',self.c['provisionConfig'],'--output-dir',self.c.get('provisionDir','/etc/drama/provisioned')]);self.save('provisioned')
    current=(Path(self.c.get('provisionDir','/etc/drama/provisioned'))/'current').resolve(strict=True);desired=json.loads(private_file(current/'desired-release.json').read_text());release_state=private_dir(self.c.get('releaseState','/var/lib/drama'))
    args=['--state-dir',str(release_state),'--clb-config',str(current/'clb.json')]
    if (release_state/'journal.json').exists():self.command([sys.executable,'-B',str(ROOT/'deploy.py'),'recover',*args])
    committed=json.loads(private_file(release_state/'current.json').read_text()) if (release_state/'current.json').exists() else None
    same=committed and committed['image']==desired['image'] and private_file(committed['envFile']).read_bytes()==private_file(current/'runtime.env').read_bytes()
    self.save('deploying')
    if same:self.command([sys.executable,'-B',str(ROOT/'deploy.py'),'resume',*args])
    else:self.command([sys.executable,'-B',str(ROOT/'deploy.py'),'deploy','--role','app','--image',desired['image'],'--env-file',str(current/'runtime.env'),*args])
    self.save('ready');self.complete('CONTINUE')
   else:
    # A single host lock also excludes concurrent manual deployment throughout drain.
    args=argparse.Namespace(state_dir=self.c.get('releaseState','/var/lib/drama'),clb_config=str(Path(self.c.get('provisionDir','/etc/drama/provisioned'))/'current'/'clb.json'),health_timeout=150)
    driver=Driver(args);release=driver.load('current.json')
    if not release or release['role']!='app':raise CloudFailure('no_app_release_to_drain')
    if phase not in ['drained','stopping','stopped']:
     self.command([driver.clb,'check-capacity',driver.clb_config]);self.save('draining');self.command([driver.clb,'detach',driver.clb_config]);self.save('drained')
    if phase!='stopped':
     self.save('stopping')
     env=driver.environment(release)
     # Pass compose settings without making them global to credential requests.
     old={key:os.environ.get(key) for key in ['APP_IMAGE','APP_ENV_FILE']};os.environ.update({k:env[k] for k in old})
     try:self.command([driver.docker,'compose','--project-name','drama-cvm','--file',str(ROOT/'compose.app.yaml'),'stop','--timeout','120'])
     finally:
      for key,value in old.items():
       if value is None:os.environ.pop(key,None)
       else:os.environ[key]=value
     self.save('stopped')
    self.complete('CONTINUE')
   print('lifecycle=completed')
  except BaseException as error:
   self.protect(error)
   # Launch failure may release failed new host, only after deploy rollback/detach.
   # Termination failure NEVER sends CONTINUE/ABANDON (both allow termination).
   raise

def main():
 p=argparse.ArgumentParser();p.add_argument('--config',required=True);p.add_argument('--event',required=True);p.add_argument('--state-dir',default='/var/lib/drama/lifecycle');a=p.parse_args()
 if os.geteuid()!=0:raise CloudFailure('root_required')
 run=Lifecycle(a.config,a.event,a.state_dir)
 def interrupted(signum,frame):raise CloudFailure('lifecycle_interrupted')
 signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
 run.run()
if __name__=='__main__':
 try:main()
 except BaseException as e:print('lifecycle failed: '+(str(e) if isinstance(e,(CloudFailure,Failure)) else type(e).__name__),file=sys.stderr);sys.exit(1)
