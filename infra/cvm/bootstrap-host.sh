#!/usr/bin/env bash
# Run on a prebuilt Ubuntu 24.04 LTS image with Docker Compose v2, Python3 and nginx.
set -euo pipefail
[[ $(id -u) == 0 ]] || { echo 'root required' >&2; exit 1; }
[[ $# == 1 && ( $1 == app || $1 == worker ) ]] || { echo 'usage: bootstrap-host.sh app|worker' >&2; exit 1; }
for program in docker python3 systemctl; do command -v "$program" >/dev/null || { echo "missing dependency: $program" >&2; exit 1; }; done
docker compose version >/dev/null
src=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
install -d -m 0755 /opt/drama-cvm
if [[ $src != /opt/drama-cvm ]]; then cp -a "$src/." /opt/drama-cvm/; fi
chown -R root:root /opt/drama-cvm
chmod -R go-w /opt/drama-cvm
install -d -m 0700 /etc/drama /var/lib/drama
printf '%s\n' "$1" > /etc/drama/host-role
chmod 0600 /etc/drama/host-role
if [[ $1 == app ]]; then
  command -v nginx >/dev/null || { echo 'nginx must be installed in the app host image' >&2; exit 1; }
  destination=/etc/nginx/conf.d/drama.conf
  backup=$(mktemp)
  if [[ -f $destination ]]; then cp "$destination" "$backup"; fi
  install -m 0644 /opt/drama-cvm/nginx.conf "$destination"
  if ! nginx -t >/dev/null 2>&1; then
    if [[ -s $backup ]]; then cp "$backup" "$destination"; else rm -f "$destination"; fi
    rm -f "$backup"; echo 'nginx validation failed; restored prior configuration' >&2; exit 1
  fi
  rm -f "$backup"
  systemctl enable --now nginx
  systemctl reload nginx
fi
install -m 0644 /opt/drama-cvm/drama.service /etc/systemd/system/drama.service
install -m 0644 /opt/drama-cvm/drama-provision.service /etc/systemd/system/drama-provision.service
install -m 0644 /opt/drama-cvm/drama-provision.timer /etc/systemd/system/drama-provision.timer
systemctl daemon-reload
systemctl enable docker drama drama-provision.timer
# Configure the encrypted manifest before starting the refresh timer.
echo 'host initialized; install root0600 encrypted provision.json/lifecycle.json, run asg-user-data.sh, then start drama-provision.timer'
