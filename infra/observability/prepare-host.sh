#!/usr/bin/env bash
set -euo pipefail
[[ $(id -u) == 0 ]] || { echo 'Run as root on the monitoring CVM' >&2; exit 1; }
install_root=${OBS_INSTALL_ROOT:-}
[[ -z $install_root || $install_root == /* ]] || { echo 'OBS_INSTALL_ROOT must be absolute' >&2; exit 1; }
config="$install_root/etc/drama"
data="$install_root/var/lib/drama"
install -d -m 0700 "$config" "$data/alerts"
install -d -m 0755 "$data/textfile"
if [[ ! -e "$config/grafana-password" ]]; then
 umask 077
 openssl rand -base64 48 > "$config/grafana-password"
fi
[[ -f "$config/grafana-password" && ! -L "$config/grafana-password" ]] || { echo 'Password must be a regular private file' >&2; exit 1; }
chown 472:472 "$config/grafana-password"
chmod 0400 "$config/grafana-password"
printf 'Created private Grafana password and metric/journal directories. No service started.\n'
