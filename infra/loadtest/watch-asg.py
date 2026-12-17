#!/usr/bin/env python3
import datetime,json,os,re,stat,sys,time
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'cvm'))
from cloud import Tencent,Metadata,CloudFailure

def private(path):
 p=Path(path)
 if not p.is_absolute() or p.is_symlink() or not p.is_file() or stat.S_IMODE(p.stat().st_mode)&0o077:raise ValueError('private absolute config required')
 return json.loads(p.read_text())
def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def emit(value):print(json.dumps(value),flush=True)
def observe(path):
 c=private(path)
 if not re.fullmatch(r'asg-[A-Za-z0-9]+',c.get('groupId','')) or not re.fullmatch(r'lb-[A-Za-z0-9]+',c.get('loadBalancerId','')):raise ValueError('ASG and CLB identifiers required')
 targets=c.get('targets',[])
 if not 2<=len(targets)<=8 or {x.get('port') for x in targets}!={8080,8081} or any(not re.fullmatch(r'lbl-[A-Za-z0-9]+',x.get('listenerId','')) or not re.fullmatch(r'loc-[A-Za-z0-9]+',x.get('locationId','')) for x in targets):raise ValueError('every api/ingest rule must have a valid listener/location/port')
 max_seconds=c.get('maxSeconds',180);poll=c.get('pollSeconds',5)
 if type(max_seconds) not in [int,float] or not 1<=max_seconds<=180 or type(poll) not in [int,float] or not 0.05<=poll<=30:raise ValueError('invalid bounded observation timing')
 if poll<1 and not os.environ.get('DRAMA_AS_ENDPOINT'):raise ValueError('subsecond polling is only for explicit local protocol fixtures')
 credentials=Metadata(c['camRole']).credentials if c.get('camRole') else private(c['credentialsFile']);scaling=Tencent('as','2018-04-19',c['region'],credentials);clb=Tencent('clb','2018-03-17',c['region'],credentials)
 def instances():
  result=[];offset=0
  while True:
   value=scaling.call('DescribeAutoScalingInstances',{'Filters':[{'Name':'auto-scaling-group-id','Values':[c['groupId']]}],'Offset':offset,'Limit':100})
   page=value.get('AutoScalingInstanceSet');total=value.get('TotalCount')
   if not isinstance(page,list) or type(total)is not int or not 0<=total<=10000:raise ValueError('invalid ASG response')
   for item in page:
    if not isinstance(item,dict) or item.get('AutoScalingGroupId')!=c['groupId'] or not re.fullmatch(r'ins-[A-Za-z0-9]+',item.get('InstanceId','')):raise ValueError('invalid instance/group response')
   result+=page;offset+=len(page)
   if offset>=total:return result
   if not page:raise ValueError('incomplete ASG pagination')
 def ready_ids(items):
  healthy={i['InstanceId'] for i in items if i.get('LifeCycleState')=='IN_SERVICE' and i.get('HealthStatus')=='HEALTHY'}
  for target in targets:
   value=clb.call('DescribeTargetHealth',{'LoadBalancerIds':[c['loadBalancerId']],'ListenerIds':[target['listenerId']],'LocationIds':[target['locationId']]});bound=set()
   for lb in value.get('LoadBalancers',[]):
    if lb.get('LoadBalancerId')!=c['loadBalancerId']:continue
    for listener in lb.get('Listeners',[]):
     if listener.get('ListenerId')!=target['listenerId']:continue
     for rule in listener.get('Rules',[]):
      if rule.get('LocationId')!=target['locationId']:continue
      for node in rule.get('Targets',[]):
       if node.get('Port')==target['port'] and node.get('HealthStatus')is True and type(node.get('Weight'))is int and 0<node['Weight']<=100:bound.add(node.get('TargetId'))
   healthy&=bound
  return healthy
 baseline=instances();initial={i['InstanceId'] for i in baseline};before_ready=ready_ids(baseline)
 if len(before_ready)<2:raise ValueError('at least two baseline instances must be IN_SERVICE/HEALTHY and serving every CLB rule')
 emit({'event':'baseline_ready','at':utc(),'instanceIds':sorted(initial),'servingInstanceIds':sorted(before_ready)})
 line=sys.stdin.readline()
 if line.strip()!='START':raise ValueError('write START only when starting the load generator')
 start=time.monotonic();started=utc();seen={};emit({'event':'pressure_started','at':started,'deadlineSeconds':max_seconds})
 while time.monotonic()-start<=max_seconds:
  items=instances();elapsed=time.monotonic()-start
  for item in items:
   ref=item['InstanceId']
   if ref not in initial and ref not in seen:seen[ref]={'firstSeenAt':utc(),'firstSeenSeconds':elapsed};emit({'event':'new_instance','instanceId':ref,**seen[ref]})
  serving=ready_ids(items);elapsed=time.monotonic()-start
  new=serving-initial
  if new and len(serving)>len(before_ready) and elapsed<=max_seconds:
   instance=sorted(new)[0];result={'event':'expansion_ready','status':'PASS','pressureStartedAt':started,'readyAt':utc(),'readySeconds':elapsed,'instanceId':instance,**seen[instance],'servingBefore':len(before_ready),'servingAfter':len(serving),'evidence':'ASG IN_SERVICE+HEALTHY and every CLB target HealthStatus=true,Weight>0'};emit(result);return result
  time.sleep(min(poll,max(0,max_seconds-(time.monotonic()-start))))
 raise ValueError('expansion deadline exceeded; creation alone is not usable capacity')
if __name__=='__main__':
 try:
  if len(sys.argv)!=2:raise ValueError('Usage: watch-asg.py /absolute/private-config.json (write START on stdin)')
  observe(sys.argv[1])
 except (ValueError,KeyError,CloudFailure)as error:emit({'event':'observation_failed','status':'FAIL','reason':str(error)});sys.exit(1)
