#!/usr/bin/env bash
# Private encrypted manifest is in the image. No plaintext credentials in user-data.
set -euo pipefail
[[ $(id -u) == 0 ]] || exit 1
base=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
exec python3 -B "$base/provision.py" --config /etc/drama/provision.json --output-dir /etc/drama/provisioned
# Deployment and CONTINUE are performed by lifecycle.py on a correlated AS message.
