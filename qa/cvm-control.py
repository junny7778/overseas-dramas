#!/usr/bin/env python3
"""Independent control-flow acceptance; only Docker/CLB/health executors are substitutes."""
import json, os, subprocess, sys, tempfile
from pathlib import Path
work=Path(tempfile.mkdtemp(prefix='qa-cvm-',dir='/tmp'));state=work/'state';state.mkdir(mode=0o700)
runtime=work/'runtime.env';runtime.write_text('PHONE_KEY=qa-old-snapshot\n');runtime.chmod(0o600)
config=work/'clb.json';config.write_text('{"fixture":true}');config.chmod(0o600)
old='registry.invalid/drama@sha256:'+'a'*64;new='registry.invalid/drama@sha256:'+'b'*64
(work/'mode').write_text('ok')
executor=r'''import json,os,sys
from pathlib import Path
w=Path(os.environ['QA_CVM_WORK']);kind=Path(sys.argv[0]).name;args=sys.argv[1:];mode=(w/'mode').read_text();image=os.environ.get('APP_IMAGE','');active=(w/'active').read_text()if(w/'active').exists()else''
if kind=='docker':action=args[args.index('--file')+2];event={'kind':kind,'action':action,'image':image,'args':args}
else:action=args[0];event={'kind':kind,'action':action,'image':image if kind=='health' else active}
with(w/'events').open('a')as f:f.write(json.dumps(event)+'\n')
new=image.endswith('b'*64)
if kind=='docker':
 if action=='pull'and new and mode=='pull-fail':sys.exit(1)
 if action=='up':(w/'active').write_text(image)
if kind=='health':
 if mode=='all-health-fail'or(new and mode=='new-health-fail'):sys.exit(1)
if kind=='clb':
 flag=w/'once-failed'
 if not flag.exists()and((action=='detach'and mode=='detach-once-fail')or(action=='attach'and active.endswith('b'*64)and mode=='attach-once-fail')):flag.write_text('failed');sys.exit(1)
'''
for name in ['docker','clb','health']:
 p=work/name;p.write_text('#!'+sys.executable+'\n'+executor);p.chmod(0o700)
env={**os.environ,'QA_CVM_WORK':str(work),'DRAMA_DOCKER_BIN':str(work/'docker'),'DRAMA_CLB_HOOK':str(work/'clb'),'DRAMA_HEALTH_HOOK':str(work/'health')}
def command(script='deploy.sh',image=old,role='app',envfile=runtime):
 args=['bash','/deployment/'+script,'--state-dir',str(state),'--clb-config',str(config)]
 if script=='deploy.sh':args+=['--role',role,'--image',image,'--env-file',str(envfile)]
 result=subprocess.run(args,env=env,capture_output=True,text=True,timeout=25)
 return{'code':result.returncode,'stdout':result.stdout,'stderr':result.stderr}
def events():return[json.loads(l)for l in(work/'events').read_text().splitlines()]if(work/'events').exists()else[]
def current():return json.loads((state/'current.json').read_text())if(state/'current.json').exists()else None
def bootstrap():
 result=command();assert result['code']==0,result;assert current()['image']==old
 (work/'events').write_text('')
def mode(value):(work/'mode').write_text(value)
def no_replacement(trace):assert not any(e['kind']=='docker'and e['action']in['stop','up','down']for e in trace),trace
scenario=sys.argv[1]
if scenario=='success-rollback':
 bootstrap();runtime.write_text('PHONE_KEY=qa-new-snapshot\n');result=command(image=new);assert result['code']==0,result
 trace=events();assert current()['image']==new
 previous=json.loads((state/'previous.json').read_text());assert previous['image']==old
 assert Path(previous['envFile']).read_text()=='PHONE_KEY=qa-old-snapshot\n'
 assert Path(current()['envFile']).read_text()=='PHONE_KEY=qa-new-snapshot\n'
 names=[(e['kind'],e['action'])for e in trace]
 assert names.index(('clb','detach'))<names.index(('docker','stop'))<names.index(('docker','up'))<names.index(('health','app'))<names.index(('clb','attach'))<names.index(('clb','verify')),trace
 rollback=command('rollback.sh');assert rollback['code']==0,rollback;assert current()['image']==old
 assert Path(current()['envFile']).read_text()=='PHONE_KEY=qa-old-snapshot\n';assert not(state/'journal.json').exists()
elif scenario=='health-failure':
 bootstrap();mode('new-health-fail');result=command(image=new);assert result['code']!=0,result;trace=events();assert current()['image']==old
 assert any(e['kind']=='docker'and e['action']=='up'and e['image']==old for e in trace)
 assert any(e['kind']=='clb'and e['action']=='attach'and e['image']==old for e in trace)
 assert not any(e['kind']=='clb'and e['action']=='attach'and e['image']==new for e in trace)
 assert not(state/'journal.json').exists()
elif scenario=='detach-once-failure':
 bootstrap();before=current();mode('detach-once-fail');result=command(image=new);assert result['code']!=0,result;trace=events();no_replacement(trace);assert current()==before
 assert sum(e['kind']=='clb'and e['action']=='detach'for e in trace)==1,trace
elif scenario=='attach-once-failure':
 bootstrap();mode('attach-once-fail');result=command(image=new);assert result['code']!=0,result;trace=events();assert current()['image']==old
 assert any(e['kind']=='docker'and e['action']=='up'and e['image']==old for e in trace)
 assert any(e['kind']=='clb'and e['action']=='verify'and e['image']==old for e in trace)
 assert not(state/'journal.json').exists()
elif scenario=='pull-failure':
 bootstrap();mode('pull-fail');result=command(image=new);assert result['code']!=0,result;trace=events();no_replacement(trace);assert not any(e['kind']=='clb'and e['action']in['detach','attach','verify']for e in trace);assert current()['image']==old
elif scenario=='recovery':
 bootstrap();mode('all-health-fail');result=command(image=new);assert result['code']!=0,result;assert(state/'journal.json').exists();assert current()['image']==old
 mode('ok');recovery=command('recover.sh');assert recovery['code']==0,recovery;trace=events();assert current()['image']==old;assert not(state/'journal.json').exists()
 assert any(e['kind']=='clb'and e['action']=='verify'and e['image']==old for e in trace)
elif scenario=='private-env-and-digest':
 runtime.chmod(0o644);result=command();assert result['code']!=0,result;assert not events()
 runtime.chmod(0o600);link=work/'linked.env';link.symlink_to(runtime);result=command(envfile=link);assert result['code']!=0,result;assert not events()
 result=command(image='registry.invalid/drama:latest');assert result['code']!=0,result;assert not events();trace=[]
elif scenario=='worker':
 result=command(role='worker');assert result['code']==0,result;trace=events();assert current()['role']=='worker';assert not any(e['kind']=='clb'for e in trace)
elif scenario.startswith('fleet-'):
 ssh=work/'ssh';ssh.write_text('#!'+sys.executable+'\n'+'''import json,sys,os
from pathlib import Path
w=Path(os.environ['QA_CVM_WORK']);args=sys.argv[1:];event={'kind':'ssh','host':args[-2],'remote':args[-1],'options':args[:-2]}
with(w/'events').open('a')as f:f.write(json.dumps(event)+'\\n')
if(w/'mode').read_text()=='fail-first'or((w/'mode').read_text()=='fail-second'and args[-2]=='qa-b'):sys.exit(1)
''');ssh.chmod(0o700);env['DRAMA_SSH_BIN']=str(ssh)
 inventory=work/'inventory';inventory.write_text('qa-a\nqa-b\nqa-c\n')
 action='rollback'if scenario=='fleet-rollback'else'deploy'
 if scenario=='fleet-stop':mode('fail-first')
 if scenario=='fleet-stop-second':mode('fail-second')
 if scenario=='fleet-invalid':inventory.write_text('qa-a\nqa-a\n')
 result=subprocess.run(['bash','/deployment/fleet-release.sh',action,str(inventory),'app',new],env=env,capture_output=True,text=True,timeout=25);trace=events()
 if scenario=='fleet-stop':assert result.returncode!=0;assert [e['host']for e in trace]==['qa-a'],trace
 elif scenario=='fleet-stop-second':assert result.returncode!=0;assert [e['host']for e in trace]==['qa-a','qa-b'],trace;assert 'host=qa-a committed'in result.stdout
 elif scenario=='fleet-invalid':assert result.returncode!=0;assert not trace
 else:
  assert result.returncode==0,result.stderr;assert [e['host']for e in trace]==['qa-a','qa-b','qa-c'],trace
  assert all('/opt/drama-cvm/rollback.sh'in e['remote']and'--image'not in e['remote']for e in trace)
 for event in trace:assert 'StrictHostKeyChecking=yes'in event['options'];assert '--clb-config'in event['remote']
else:raise AssertionError('unknown scenario')
print(json.dumps({'scenario':scenario,'result':'PASS','currentImage':current()['image']if current()else None,'events':trace,'scope':'Linux root actual deployment scripts with controlled Docker/CLB/health substitutes; NOT cloud deployment acceptance'}))
