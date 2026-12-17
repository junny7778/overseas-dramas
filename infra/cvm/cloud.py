"""Tencent public protocols. Test endpoints may only replace transport with loopback."""
import datetime,hashlib,hmac,json,os,re,time,urllib.request,urllib.error,urllib.parse,ipaddress
class CloudFailure(Exception):
 def __init__(self,code):self.code=code;super().__init__(code)
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):raise CloudFailure('redirect_rejected')
def endpoint(name,default):
 value=os.environ.get(name,default);u=urllib.parse.urlsplit(value)
 if value!=default:
  try:local=ipaddress.ip_address(u.hostname).is_loopback
  except ValueError:local=False
  if not local or u.scheme!='http' or u.username or u.password or u.query or u.fragment:raise CloudFailure('invalid_test_endpoint')
 return value
OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
def http(url,body=None,headers=None):
 try:
  request=urllib.request.Request(url,data=body,headers=headers or {},method='POST' if body is not None else 'GET')
  with OPENER.open(request,timeout=10) as response:
   result=response.read(1048577)
   if len(result)>1048576:raise CloudFailure('response_too_large')
   return result
 except CloudFailure:raise
 except Exception:raise CloudFailure('transport_failed') from None
class Metadata:
 def __init__(self,role):
  if not isinstance(role,str) or not re.fullmatch(r'[A-Za-z0-9_+=,.@-]{1,128}',role):raise CloudFailure('invalid_cam_role')
  self.role=role;self.base=endpoint('DRAMA_METADATA_ENDPOINT','http://metadata.tencentyun.com/latest/meta-data/').rstrip('/')+'/'
 def get(self,key):return http(self.base+key).decode().strip()
 def credentials(self):
  try:r=json.loads(self.get('cam/security-credentials/'+urllib.parse.quote(self.role,safe='')))
  except CloudFailure:raise
  except Exception:raise CloudFailure('invalid_metadata_credentials') from None
  if r.get('Code')!='Success' or type(r.get('ExpiredTime')) is not int or r['ExpiredTime']<time.time()+120:raise CloudFailure('metadata_credentials_expired')
  if not all(isinstance(r.get(k),str) and r[k] and not any(c in r[k] for c in '\r\n') for k in ['TmpSecretId','TmpSecretKey','Token']):raise CloudFailure('invalid_metadata_credentials')
  return {'secretId':r['TmpSecretId'],'secretKey':r['TmpSecretKey'],'token':r['Token'],'expiresAt':r['ExpiredTime']}
class Tencent:
 def __init__(self,service,version,region,credentials):self.service=service;self.version=version;self.region=region;self.credentials=credentials
 def call(self,action,payload):
  creds=self.credentials() if callable(self.credentials) else self.credentials
  if creds.get('expiresAt',time.time()+1000)<time.time()+60:raise CloudFailure('credentials_expired')
  host=self.service+'.tencentcloudapi.com';now=int(time.time());date=datetime.datetime.fromtimestamp(now,datetime.timezone.utc).strftime('%Y-%m-%d')
  body=json.dumps(payload,separators=(',',':'),ensure_ascii=False).encode()
  canonical='POST\n/\n\ncontent-type:application/json; charset=utf-8\nhost:'+host+'\n\ncontent-type;host\n'+hashlib.sha256(body).hexdigest()
  scope=date+'/'+self.service+'/tc3_request';tosign='TC3-HMAC-SHA256\n'+str(now)+'\n'+scope+'\n'+hashlib.sha256(canonical.encode()).hexdigest()
  def sign(k,v):return hmac.new(k,v.encode(),hashlib.sha256).digest()
  key=sign(sign(sign(('TC3'+creds['secretKey']).encode(),date),self.service),'tc3_request')
  signature=hmac.new(key,tosign.encode(),hashlib.sha256).hexdigest()
  headers={'Host':host,'Content-Type':'application/json; charset=utf-8','X-TC-Action':action,'X-TC-Version':self.version,'X-TC-Timestamp':str(now),'X-TC-Region':self.region,'Authorization':'TC3-HMAC-SHA256 Credential='+creds['secretId']+'/'+scope+', SignedHeaders=content-type;host, Signature='+signature}
  if creds.get('token'):headers['X-TC-Token']=creds['token']
  url=endpoint('DRAMA_'+self.service.upper()+'_ENDPOINT','https://'+host+'/')
  try:r=json.loads(http(url,body,headers))['Response']
  except CloudFailure:raise
  except Exception:raise CloudFailure('invalid_cloud_response') from None
  if not isinstance(r,dict):raise CloudFailure('invalid_cloud_response')
  if 'Error' in r:raise CloudFailure(re.sub(r'[^A-Za-z0-9.]','',str(r['Error'].get('Code','Unknown'))))
  if not isinstance(r.get('RequestId'),str) or not r['RequestId']:raise CloudFailure('missing_request_id')
  return r
