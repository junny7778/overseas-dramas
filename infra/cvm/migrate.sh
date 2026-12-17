#!/usr/bin/env bash
set -euo pipefail
[[ $(id -u) == 0 && $# == 2 ]] || { echo 'usage (root): migrate.sh DIGEST_IMAGE /absolute/migration.env' >&2; exit 1; }
export PYTHONDONTWRITEBYTECODE=1
exec python3 -B - "$1" "$2" <<'PY'
import importlib.util,subprocess,sys
spec=importlib.util.spec_from_file_location('deploy','/opt/drama-cvm/deploy.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
try:
 image,path=sys.argv[1:]
 if not m.IMAGE.fullmatch(image):raise m.Failure('digest image required')
 source=m.private_file(path)
 if source.name!='migration.env':raise m.Failure('dedicated migration.env required')
 docker=m.executable('DRAMA_DOCKER_BIN','/usr/bin/docker')
 # Capture diagnostics: driver errors can contain credential-bearing URLs.
 for cmd in [[docker,'pull',image],[docker,'run','--rm','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges:true','--env-file',str(source),'-e','NODE_ENV=production','-e','DEV_ADAPTERS=false','-e','ROLE=worker','--tmpfs','/tmp:size=64m',image,'node','apps/server/dist/migrate.js']]:
  r=subprocess.run(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=1800)
  if r.returncode:raise m.Failure('migration executor failed; inspect secured operator telemetry')
 print('migration=completed')
except Exception as e:
 print(str(e) if isinstance(e,m.Failure) else 'migration failed',file=sys.stderr);sys.exit(1)
PY
