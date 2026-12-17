#!/usr/bin/env python3
import datetime,json,math,os,re,stat,sys,tempfile,time
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'cvm'))
from cloud import Tencent,Metadata,CloudFailure
ALLOWED={'drama_cloud_mysql_cpu_percent','drama_cloud_mysql_connections_percent','drama_cloud_mysql_slow_queries','drama_cloud_mysql_slow_queries_baseline','drama_cloud_redis_cpu_percent','drama_cloud_redis_connections_percent','drama_cdn_hour_bytes','drama_cdn_7day_same_hour_mean_bytes'}
def private(path):
 p=Path(path)
 if not p.is_absolute() or p.is_symlink() or not p.is_file() or stat.S_IMODE(p.stat().st_mode)&0o077:raise ValueError('configuration must be an absolute private file')
 return json.loads(p.read_text())
def run(config):
 c=private(config);provider=Metadata(c['camRole']).credentials if c.get('camRole') else private(c['credentialsFile']);api=Tencent('monitor','2018-07-24',c['region'],provider)
 now=int(time.time());metrics={};seen=set()
 for item in c['series']:
  name=item['name'];mode=item.get('mode','latest');instance=item['instance']
  if name not in ALLOWED or not re.fullmatch(r'[A-Za-z0-9_.-]{1,128}',instance) or (name,instance) in seen:raise ValueError('invalid or duplicate metric series')
  seen.add((name,instance));period=int(item.get('period',60))
  if period not in [60,300,3600] or mode not in ['latest','same_hour_7days','completed_hour']:raise ValueError('invalid collection period/mode')
  end=now-now%3600 if mode in ['same_hour_7days','completed_hour'] else now;start=end-(8*86400 if mode=='same_hour_7days' else 7200 if mode=='completed_hour' else 600)
  iso=lambda stamp:datetime.datetime.fromtimestamp(stamp,datetime.timezone.utc).isoformat()
  response=api.call('GetMonitorData',{'Namespace':item['namespace'],'MetricName':item['metric'],'Period':period,'StartTime':iso(start),'EndTime':iso(end),'Instances':[{'Dimensions':item['dimensions']}]})
  points=response.get('DataPoints',[])
  if len(points)!=1:raise ValueError('expected exactly one resource series')
  values=points[0].get('Values',[]);times=points[0].get('Timestamps',[])
  if not values or len(values)!=len(times) or any(type(v) not in [int,float] or not math.isfinite(v) or v<0 for v in values):raise ValueError('invalid/missing metric samples')
  if any(type(t) not in [int,float] or not math.isfinite(t) or int(t)!=t or t<0 for t in times) or len(set(times))!=len(times):raise ValueError('invalid metric timestamps')
  samples={int(t):float(v) for t,v in zip(times,values)}
  if mode=='same_hour_7days':
   if period!=3600:raise ValueError('same-hour baseline requires hourly period')
   required=[end-3600-i*86400 for i in range(1,8)]
   if any(t not in samples for t in required):raise ValueError('seven comparable completed hours are required')
   value=sum(samples[t] for t in required)/7
  elif mode=='completed_hour':
   if period!=3600 or end-3600 not in samples:raise ValueError('completed hour sample required')
   value=samples[end-3600]
  else:
   latest=max(samples)
   max_age=int(item.get('maxAgeSeconds',600))
   if not 60<=max_age<=600 or latest>now+60:raise ValueError('invalid metric freshness bound')
   if now-latest>max_age:raise ValueError('latest cloud metric is stale')
   value=samples[latest]
  scale=float(item.get('scale',1));value*=scale
  if not math.isfinite(value) or scale<=0:raise ValueError('invalid metric scale')
  metrics[(name,instance)]=value
 if {name for name,_instance in metrics}!=ALLOWED:raise ValueError('all eight operational metrics are required before updating freshness')
 output=Path(c['output'])
 if not output.is_absolute() or output.suffix!='.prom':raise ValueError('output must be an absolute .prom path')
 output.parent.mkdir(parents=True,exist_ok=True)
 lines=[f'{name}{{instance="{instance}"}} {value}' for (name,instance),value in sorted(metrics.items())]+[f'drama_cloud_metrics_collected_at_seconds {now}']
 fd,temp=tempfile.mkstemp(prefix='.cloud-',dir=output.parent)
 try:
  with os.fdopen(fd,'w') as file:file.write('\n'.join(lines)+'\n')
  os.chmod(temp,0o644);os.replace(temp,output)
 finally:
  if os.path.exists(temp):os.unlink(temp)
 return {'collected':len(metrics),'timestamp':now}
if __name__=='__main__':
 try:
  if len(sys.argv)!=2:raise ValueError('Usage: cloud-metrics.py /absolute/private-config.json')
  print(json.dumps(run(sys.argv[1])))
 except (ValueError,KeyError,CloudFailure) as error:print('Cloud metrics collection failed: '+str(error),file=sys.stderr);sys.exit(1)
