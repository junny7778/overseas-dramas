#!/usr/bin/env python3
"""Prepare official LogListener file collection and explicitly bind via CLS TC3."""
import argparse,json,os,re,sys,tempfile
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent));from collector import private,atomic
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'cvm'));from cloud import Tencent,Metadata,CloudFailure
UUID=r'[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}'
def plan(c):
 for key in ['logsetId','topicId','machineGroupId']:
  if not isinstance(c.get(key),str) or not re.fullmatch(UUID,c[key]):raise ValueError('invalid resource ID')
 if not re.fullmatch(r'(?:ap|na|eu|sa|me)-[a-z]+(?:-[a-z0-9]+)?',c.get('region','')):raise ValueError('invalid region')
 path=c.get('normalizedPath','')
 if not re.fullmatch(r'/[A-Za-z0-9_./-]+\.jsonl',path) or '..' in Path(path).parts:raise ValueError('invalid normalized path')
 if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}',c.get('name','')):raise ValueError('invalid config name')
 create={'Name':c['name'],'Output':c['topicId'],'Path':path,'LogType':'json_log','InputType':'file'}
 index={'TopicId':c['topicId'],'Status':True,'Rule':{'KeyValue':{'CaseSensitive':False,'KeyValues':[{'Key':key,'Value':{'Type':'text','SqlFlag':True}} for key in ['request_id','site_id','person_id','client_ip','role']]}}}
 return {'CreateConfig':create,'ModifyIndex':index,'binding':{'GroupId':c['machineGroupId']},'deliveryVerification':'not_verified'}
def apply(c,statepath):
 p=plan(c)
 if c.get('dedicatedTopic') is not True:raise ValueError('index replacement requires dedicatedTopic=true')
 journal=Path(statepath)
 if not journal.is_absolute() or journal.is_symlink():raise ValueError('absolute journal path required')
 provider=Metadata(c['camRole']).credentials if c.get('camRole') else private(c['credentialsFile']);api=Tencent('cls','2020-10-16',c['region'],provider)
 topics=api.call('DescribeTopics',{'Filters':[{'Key':'topicId','Values':[c['topicId']]}],'Limit':100}).get('Topics',[])
 matches=[t for t in topics if t.get('TopicId')==c['topicId'] and t.get('LogsetId')==c['logsetId'] and t.get('Status') is True]
 if len(matches)!=1:raise ValueError('topic/logset not active or not matched')
 groups=api.call('DescribeMachineGroups',{'Filters':[{'Key':'machineGroupId','Values':[c['machineGroupId']]}],'Limit':100}).get('MachineGroups',[])
 if len([g for g in groups if g.get('GroupId')==c['machineGroupId']])!=1:raise ValueError('machine group not found')
 # Private journal supports retries after binding/index failure; mismatched intent is rejected.
 state=private(statepath) if Path(statepath).exists() else {}
 if state and state.get('plan')!=p:raise ValueError('journal belongs to another plan')
 if not state:
  result=api.call('CreateConfig',p['CreateConfig']);identifier=result.get('ConfigId')
  if not isinstance(identifier,str) or not re.fullmatch(UUID,identifier):raise ValueError('invalid ConfigId response')
  state={'plan':p,'configId':identifier,'stage':'created'};atomic(statepath,state)
 try:api.call('ModifyIndex',p['ModifyIndex'])
 except CloudFailure as error:
  if error.code!='ResourceNotFound.IndexNotExist':raise
  api.call('CreateIndex',p['ModifyIndex'])
 state['stage']='indexed';atomic(statepath,state)
 api.call('ApplyConfigToMachineGroup',{'ConfigId':state['configId'],**p['binding']});state['stage']='bound';atomic(statepath,state)
 return {'configId':state['configId'],'stage':'bound','deliveryVerification':'not_verified'}
if __name__=='__main__':
 try:
  parser=argparse.ArgumentParser();parser.add_argument('command',choices=['prepare','apply']);parser.add_argument('config');parser.add_argument('--output',required=True);parser.add_argument('--confirm',default='');args=parser.parse_args();c=private(args.config)
  if args.command=='prepare':result=plan(c);atomic(args.output,result)
  else:
   if args.confirm!='BIND_CLS_RESOURCES':raise ValueError('explicit binding confirmation required')
   result=apply(c,args.output)
  print(json.dumps(result))
 except (ValueError,KeyError,OSError,CloudFailure) as error:print('CLS configuration rejected: '+type(error).__name__,file=sys.stderr);sys.exit(1)
