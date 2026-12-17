#!/usr/bin/env bash
set -euo pipefail
role=$(cat /etc/drama/host-role)
args=()
if [[ $role == app ]]; then args+=(--clb-config /etc/drama/provisioned/current/clb.json); fi
exec /usr/bin/python3 /opt/drama-cvm/deploy.py resume --state-dir /var/lib/drama "${args[@]}"
