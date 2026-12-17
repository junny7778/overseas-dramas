#!/usr/bin/env python3
"""Offline protocol fixture, not a cloud integration test.
Source: https://cloud.tencent.com/document/product/214/30694 TargetHealth.
"""
import importlib.util,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
s=importlib.util.spec_from_file_location('clb',Path(__file__).resolve().parents[1]/'clb-hook.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
t={'listenerId':'lbl-api','locationId':'loc-api','port':8080}
c={'instanceId':'ins-self','loadBalancerId':'lb-test','targets':[t]}
class Fixture(m.CLB):
 def __init__(self):super().__init__(c,{});self.calls=[];self.weight=10;self.healthy=True
 def api(self,action,payload):
  self.calls.append((action,payload))
  if action=='DescribeTargetHealth':return {'LoadBalancers':[{'LoadBalancerId':'lb-test','Listeners':[{'ListenerId':'lbl-api','Rules':[{'LocationId':'loc-api','Targets':[{'TargetId':'ins-other','IP':'10.0.0.2','Port':8080,'HealthStatus':self.healthy,'Weight':self.weight}]}]}]}]}
  if action=='DescribeTargets':return {'Listeners':[{'ListenerId':'lbl-api','Rules':[{'LocationId':'loc-api','Targets':[{'InstanceId':'ins-self','Port':8080,'Weight':10}]}]}]}
  if action=='DescribeTaskStatus':return {'Status':0}
  return {'RequestId':'task-test'}
f=Fixture();f.execute('check-capacity');assert f.health(t)[0]['Weight']==10
assert f.own(f.bindings(t)[0],t)
f.mutate('RegisterTargets',{});assert f.calls[-1]==('DescribeTaskStatus',{'TaskId':'task-test'})
for weight,health in [(0,True),(10,False)]:
 f.weight=weight;f.healthy=health
 try:f.execute('check-capacity')
 except m.CloudFailure:pass
 else:raise AssertionError('unsafe remaining capacity accepted')
print('PASS CLB official response nesting, weight/health capacity gating, async RequestId polling (offline)')
