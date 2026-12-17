#!/usr/bin/env python3
"""Single-host digest deployment. No shell evaluation of runtime secrets."""
import argparse, json, os, re, signal, stat, subprocess, sys, tempfile, time
from pathlib import Path
import fcntl
ROOT=Path(__file__).resolve().parent
IMAGE=re.compile(r'^[a-zA-Z0-9][a-zA-Z0-9./:_-]*@sha256:[a-f0-9]{64}$')
class Failure(Exception): pass

def private_file(path):
    p=Path(path)
    if not p.is_absolute() or p.is_symlink() or not p.is_file(): raise Failure('private file must be absolute, regular and not a symlink')
    st=p.stat()
    if st.st_uid!=0 or stat.S_IMODE(st.st_mode)!=0o600: raise Failure('private files must be root-owned mode 0600')
    return p

def atomic(path,value):
    temp=path.with_name(path.name+'.tmp')
    with open(temp,'w',opener=lambda p,f:os.open(p,f,0o600)) as f:
        json.dump(value,f);f.flush();os.fsync(f.fileno())
    os.replace(temp,path)
    fd=os.open(str(path.parent),os.O_DIRECTORY);os.fsync(fd);os.close(fd)

def executable(name,default):
    path=Path(os.environ.get(name,default))
    if not path.is_absolute() or not os.access(path,os.X_OK): raise Failure('executor must be an absolute executable: '+name)
    return str(path)

class Driver:
    def __init__(self,args):
        self.args=args;self.state=Path(args.state_dir)
        self.clb_config=str(Path(args.clb_config).resolve(strict=True)) if args.clb_config else None
        if not self.state.is_absolute() or self.state.is_symlink():raise Failure('state directory must be absolute and not a symlink')
        self.state.mkdir(mode=0o700,parents=True,exist_ok=True)
        if self.state.stat().st_uid!=0 or stat.S_IMODE(self.state.stat().st_mode)!=0o700:raise Failure('state directory must be root-owned mode 0700')
        self.docker=executable('DRAMA_DOCKER_BIN','/usr/bin/docker')
        self.clb=executable('DRAMA_CLB_HOOK',str(ROOT/'clb-hook.py'))
        self.health=os.environ.get('DRAMA_HEALTH_HOOK')
        if self.health:self.health=executable('DRAMA_HEALTH_HOOK',self.health)
        self.lock=open(self.state/'release.lock','a');fcntl.flock(self.lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    def run(self,argv,env=None,capture=False):
        result=subprocess.run(argv,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=300)
        # Docker/environment diagnostics may contain credentials. Never forward them.
        if result.returncode:raise Failure('executor failed: '+Path(argv[0]).name)
        return result.stdout if capture else None
    def load(self,name):
        path=self.state/name
        if not path.exists():return None
        private_file(path)
        return json.loads(path.read_text())
    def environment(self,release):
        if not IMAGE.fullmatch(release['image']):raise Failure('image must be pinned to a sha256 digest')
        private_file(release['envFile'])
        return {**os.environ,'APP_IMAGE':release['image'],'APP_ENV_FILE':release['envFile']}
    def compose(self,release,*commands):
        return self.run([self.docker,'compose','--project-name','drama-cvm','--file',str(ROOT/('compose.'+release['role']+'.yaml')),*commands],self.environment(release),capture=True)
    def lb(self,action,release):
        if release['role']!='app':return
        if not self.clb_config:raise Failure('app hosts require --clb-config')
        config=private_file(self.clb_config)
        self.run([self.clb,action,str(config)])
    def healthy(self,release):
        if self.health:
            self.run([self.health,release['role']],self.environment(release));return
        expected=['api','ingest'] if release['role']=='app' else ['worker']
        deadline=time.monotonic()+self.args.health_timeout
        while time.monotonic()<deadline:
            ids=self.compose(release,'ps','--all','--quiet').split()
            if len(ids)==len(expected):
                raw=self.run([self.docker,'inspect',*ids],capture=True)
                containers=json.loads(raw)
                services={c.get('Config',{}).get('Labels',{}).get('com.docker.compose.service') for c in containers}
                if services==set(expected) and all(c.get('State',{}).get('Health',{}).get('Status')=='healthy' and c.get('State',{}).get('Running') for c in containers):return
            time.sleep(2)
        raise Failure('candidate readiness timed out')
    def phase(self,value,journal):
        atomic(self.state/'journal.json',{**journal,'phase':value});print('phase='+value,flush=True)
    def restore(self,old,candidate,journal):
        self.phase('restoring',journal)
        # If candidate attachment was partial or unknown, first detach all targets.
        if candidate['role']=='app':self.lb('detach',candidate)
        self.compose(candidate,'stop','--timeout','120')
        if old:
            self.compose(old,'up','--detach','--force-recreate','--remove-orphans');self.healthy(old);self.lb('attach',old);self.lb('verify',old)
            atomic(self.state/'current.json',old)
        else:
            self.compose(candidate,'down');(self.state/'current.json').unlink(missing_ok=True)
        (self.state/'journal.json').unlink(missing_ok=True)
    def deploy(self,candidate):
        old=self.load('current.json')
        if old and old['role']!=candidate['role']:raise Failure('cannot change host role during deployment')
        if self.load('journal.json'):raise Failure('unfinished deployment; run recover.sh before another release')
        self.environment(candidate)
        if candidate['role']=='app':self.lb('validate',candidate)
        # All downloads/config validation happen while the old process still serves.
        self.compose(candidate,'config','--quiet');self.compose(candidate,'pull')
        journal={'old':old,'candidate':candidate}
        self.phase('prepared',journal)
        stopping=False
        try:
            if old:
                self.lb('check-capacity',old);self.lb('detach',old)
            self.phase('drained',journal)
            if old:
                self.phase('stopping',journal);stopping=True;self.compose(old,'stop','--timeout','120')
            self.phase('starting',journal)
            self.compose(candidate,'up','--detach','--force-recreate','--remove-orphans');self.healthy(candidate)
            self.phase('healthy',journal);self.lb('attach',candidate);self.lb('verify',candidate)
            if old:atomic(self.state/'previous.json',old)
            atomic(self.state/'current.json',candidate)
            (self.state/'journal.json').unlink(missing_ok=True)
            print('release=committed',flush=True)
        except BaseException:
            try:
                if old and not stopping:
                    self.healthy(old);self.lb('attach',old);self.lb('verify',old);(self.state/'journal.json').unlink(missing_ok=True)
                else:self.restore(old,candidate,journal)
                print('release=restored',flush=True)
            except BaseException:print('release=RECOVERY_REQUIRED CLB state unconfirmed; journal retained',file=sys.stderr,flush=True)
            raise
    def recover(self):
        journal=self.load('journal.json')
        if not journal:raise Failure('no unfinished release to recover')
        if journal.get('old') and journal['phase'] in ['prepared','drained']:
            self.healthy(journal['old']);self.lb('attach',journal['old']);self.lb('verify',journal['old']);(self.state/'journal.json').unlink(missing_ok=True)
        else:self.restore(journal['old'],journal['candidate'],journal)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('mode',choices=['deploy','rollback','recover','resume'])
    parser.add_argument('--role',choices=['app','worker']);parser.add_argument('--image');parser.add_argument('--env-file');parser.add_argument('--state-dir',default='/var/lib/drama');parser.add_argument('--clb-config');parser.add_argument('--health-timeout',type=int,default=150)
    args=parser.parse_args()
    if os.geteuid()!=0:raise Failure('run as root; environment ownership checks cannot be bypassed')
    if not 5<=args.health_timeout<=600:raise Failure('health timeout must be 5..600 seconds')
    # Freeze a shared generation pointer once: timer rotation cannot mix env/CLB.
    if args.env_file and args.clb_config and Path(args.env_file).parent==Path(args.clb_config).parent:
        parent=Path(args.env_file).parent.resolve(strict=True)
        args.env_file=str(parent/Path(args.env_file).name);args.clb_config=str(parent/Path(args.clb_config).name)
    driver=Driver(args)
    def interrupted(_signum,_frame):raise Failure('release interrupted')
    signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
    if args.mode=='recover':driver.recover();return
    if args.mode=='resume':
        if driver.load('journal.json'):driver.recover()
        current=driver.load('current.json')
        if not current:raise Failure('no committed release')
        driver.compose(current,'up','--detach','--remove-orphans');driver.healthy(current);driver.lb('attach',current);driver.lb('verify',current);return
    if args.mode=='rollback':
        previous=driver.load('previous.json')
        if not previous:raise Failure('no previous committed release')
        driver.deploy(previous);return
    if not args.role or not args.image or not args.env_file:raise Failure('deploy requires role, digest image and env-file')
    if not IMAGE.fullmatch(args.image):raise Failure('image must be pinned to a sha256 digest')
    source=private_file(args.env_file)
    release_dir=Path(tempfile.mkdtemp(prefix='release-',dir=str(driver.state)));os.chmod(release_dir,0o700)
    target=release_dir/'runtime.env'
    with open(target,'wb',opener=lambda p,f:os.open(p,f,0o600)) as f:f.write(source.read_bytes());f.flush();os.fsync(f.fileno())
    driver.deploy({'role':args.role,'image':args.image,'envFile':str(target)})
if __name__=='__main__':
    try:main()
    except BaseException as error:
        print('deployment failed: '+(str(error) if isinstance(error,Failure) else type(error).__name__),file=sys.stderr);sys.exit(1)
