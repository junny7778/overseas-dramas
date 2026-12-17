#!/usr/bin/env bash
# Serial batches of one; stop at the first failed host. No secret contents over argv.
set -euo pipefail
[[ $# == 4 && ( $1 == deploy || $1 == rollback ) && ( $3 == app || $3 == worker ) ]] || { echo 'usage: fleet-release.sh deploy|rollback INVENTORY app|worker DIGEST_IMAGE_OR_UNUSED' >&2; exit 1; }
action=$1;inventory=$2;role=$3;image=$4
[[ -f $inventory ]] || exit 1
if [[ $action == deploy ]]; then [[ $image =~ ^[a-zA-Z0-9][a-zA-Z0-9./:_-]*@sha256:[a-f0-9]{64}$ ]] || { echo 'digest image required' >&2; exit 1; }; fi
ssh_bin=${DRAMA_SSH_BIN:-/usr/bin/ssh}
[[ $ssh_bin == /* && -x $ssh_bin ]] || exit 1
hosts=()
while IFS= read -r host || [[ -n $host ]]; do
  [[ -z $host || $host == \#* ]] && continue
  [[ $host =~ ^[a-zA-Z0-9][a-zA-Z0-9_.@-]*$ ]] || { echo 'invalid inventory host' >&2; exit 1; }
  for seen in "${hosts[@]}"; do [[ $seen != "$host" ]] || { echo 'duplicate inventory host' >&2; exit 1; }; done
  hosts+=("$host")
done < "$inventory"
[[ ${#hosts[@]} -ge 2 ]] || { echo 'fleet must contain at least two hosts' >&2; exit 1; }
for host in "${hosts[@]}"; do
  args=(sudo -n "/opt/drama-cvm/$action.sh" --state-dir /var/lib/drama)
  if [[ $action == deploy ]]; then args+=(--role "$role" --image "$image" --env-file /etc/drama/provisioned/current/runtime.env); fi
  if [[ $role == app ]]; then args+=(--clb-config /etc/drama/provisioned/current/clb.json); fi
  printf -v remote '%q ' "${args[@]}"
  "$ssh_bin" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 "$host" "$remote"
  echo "host=$host committed"
done
