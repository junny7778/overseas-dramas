#!/usr/bin/env python3
"""Tencent CLB v2018-03-17 adapter. No third-party dependencies or fake success."""
import datetime, hashlib, hmac, json, os, re, stat, sys, time, urllib.request
from pathlib import Path
from cloud import CloudFailure

def private_json(path):
    p=Path(path)
    if not p.is_absolute() or p.is_symlink() or not p.is_file():raise CloudFailure('invalid private configuration path')
    s=p.stat()
    if s.st_uid!=0 or stat.S_IMODE(s.st_mode)!=0o600:raise CloudFailure('cloud configuration must be root-owned 0600')
    return json.loads(p.read_text())
def checked(path):
    c=private_json(path)
    for key,prefix in [('loadBalancerId','lb-'),('instanceId','ins-')]:
        if not re.fullmatch(prefix+r'[a-zA-Z0-9]+',c.get(key,'')):raise CloudFailure('invalid '+key)
    if not re.fullmatch(r'[a-z]+-[a-z]+(?:-[a-z]+)?',c.get('region','')):raise CloudFailure('invalid region')
    targets=c.get('targets',[])
    if not isinstance(targets,list) or not 2<=len(targets)<=8:raise CloudFailure('configure every CLB rule, 2..8 targets')
    for t in targets:
        if not re.fullmatch(r'lbl-[a-zA-Z0-9]+',t.get('listenerId','')) or not re.fullmatch(r'loc-[a-zA-Z0-9]+',t.get('locationId','')):raise CloudFailure('invalid CLB rule')
        if t.get('port') not in [8080,8081] or type(t.get('weight',10)) is not int or not 1<=t.get('weight',10)<=100:raise CloudFailure('invalid target port/weight')
    if {t['port'] for t in targets}!={8080,8081}:raise CloudFailure('both api and ingest rules are required')
    if len({(t['listenerId'],t['locationId'],t['port']) for t in targets})!=len(targets):raise CloudFailure('duplicate target rule')
    if type(c.get('drainSeconds',60)) is not int or not 30<=c.get('drainSeconds',60)<=180:raise CloudFailure('drainSeconds must be 30..180')
    credentials=private_json(c['credentialsFile'])
    if not all(isinstance(credentials.get(k),str) and credentials[k] for k in ['secretId','secretKey']):raise CloudFailure('missing cloud credentials')
    return c,credentials

class CLB:
    def __init__(self,c,credentials):self.c=c;self.credentials=credentials
    def api(self,action,payload):
        from cloud import Tencent,Metadata,CloudFailure
        try:
            source=Metadata(self.c['camRole']).credentials if self.c.get('camRole') else self.credentials
            return Tencent('clb','2018-03-17',self.c['region'],source).call(action,payload)
        except CloudFailure as error:raise CloudFailure(str(error)) from None
    def mutate(self,action,payload):
        request=self.api(action,payload).get('RequestId')
        if not request:raise CloudFailure('missing CLB RequestId')
        deadline=time.monotonic()+20
        while time.monotonic()<deadline:
            status=self.api('DescribeTaskStatus',{'TaskId':request}).get('Status')
            if status==0:return
            if status!=2:raise CloudFailure('CLB asynchronous task failed')
            time.sleep(1)
        raise CloudFailure('CLB asynchronous task timeout')
    def bindings(self,t):
        response=self.api('DescribeTargets',{'LoadBalancerId':self.c['loadBalancerId'],'ListenerIds':[t['listenerId']],'Filters':[{'Name':'location-id','Values':[t['locationId']]}]})
        for listener in response.get('Listeners',[]):
            if listener.get('ListenerId')==t['listenerId']:
                for rule in listener.get('Rules') or []:
                    if rule.get('LocationId')==t['locationId']:return rule.get('Targets') or []
        return []
    def health(self,t):
        response=self.api('DescribeTargetHealth',{'LoadBalancerIds':[self.c['loadBalancerId']],'ListenerIds':[t['listenerId']],'LocationIds':[t['locationId']]})
        for lb in response.get('LoadBalancers',[]):
            if lb.get('LoadBalancerId')!=self.c['loadBalancerId']:continue
            for listener in lb.get('Listeners') or []:
                if listener.get('ListenerId')!=t['listenerId']:continue
                for rule in listener.get('Rules') or []:
                    if rule.get('LocationId')==t['locationId']:return rule.get('Targets') or []
        return []
    def own(self,entry,t):return entry.get('InstanceId',entry.get('TargetId'))==self.c['instanceId'] and entry.get('Port')==t['port']
    def execute(self,action):
        if action=='validate':return
        if action=='check-capacity':
            for t in self.c['targets']:
                if not any(x.get('TargetId')!=self.c['instanceId'] and x.get('HealthStatus') is True and x.get('Weight',0)>0 for x in self.health(t)):raise CloudFailure('another healthy backend is required for every rule')
            return
        if action in ['detach','attach']:
            for t in self.c['targets']:
                own=any(self.own(x,t) for x in self.bindings(t))
                payload={'LoadBalancerId':self.c['loadBalancerId'],'ListenerId':t['listenerId'],'LocationId':t['locationId'],'Targets':[{'InstanceId':self.c['instanceId'],'Port':t['port'],**({'Weight':t.get('weight',10)} if action=='attach' else {})}]}
                if action=='detach' and own:self.mutate('DeregisterTargets',payload)
                if action=='attach':self.mutate('ModifyTargetWeight' if own else 'RegisterTargets',payload)
            if action=='detach':
                if any(any(self.own(x,t) for x in self.bindings(t)) for t in self.c['targets']):raise CloudFailure('CLB still has registered targets')
                time.sleep(self.c.get('drainSeconds',60));return
        deadline=time.monotonic()+90
        while time.monotonic()<deadline:
            if all(any(self.own(x,t) and x.get('HealthStatus') is True and x.get('Weight',0)>0 for x in self.health(t)) for t in self.c['targets']):return
            time.sleep(3)
        raise CloudFailure('CLB target health not ready')

if __name__=='__main__':
    try:
        if len(sys.argv)!=3 or sys.argv[1]not in ['validate','check-capacity','detach','attach','verify']:raise CloudFailure('usage: clb-hook.py ACTION /absolute/private/clb.json')
        c,credentials=checked(sys.argv[2]);CLB(c,credentials).execute(sys.argv[1]);print('clb='+sys.argv[1]+':confirmed')
    except Exception as error:print('CLB hook failed: '+(str(error) if isinstance(error,CloudFailure) else type(error).__name__),file=sys.stderr);sys.exit(1)
