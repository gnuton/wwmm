#!/usr/bin/env bash
# Convenience entry point: install k3s + ARC + runner scale set.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"
"$SCRIPT_DIR/install-k3s.sh"
"$SCRIPT_DIR/install-arc.sh"

log "Everything installed. Cluster + autoscaling runners ready."
