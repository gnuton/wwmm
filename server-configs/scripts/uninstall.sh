#!/usr/bin/env bash
# Remove ARC runner scale set + controller. Optionally remove k3s.
#   REMOVE_K3S=true sudo ./scripts/uninstall.sh
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"

need kubectl
need helm

ARC_CONTROLLER_RELEASE="${ARC_CONTROLLER_RELEASE:-arc}"
ARC_RUNNER_RELEASE="${ARC_RUNNER_RELEASE:-arc-runner-set}"
ARC_SYSTEM_NAMESPACE="${ARC_SYSTEM_NAMESPACE:-arc-systems}"
ARC_RUNNER_NAMESPACE="${ARC_RUNNER_NAMESPACE:-arc-runners}"
REMOVE_K3S="${REMOVE_K3S:-false}"

if [[ -z "${KUBECONFIG:-}" ]]; then
  if [[ -f "$REAL_HOME/.kube/config" ]]; then
    export KUBECONFIG="$REAL_HOME/.kube/config"
  else
    export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
  fi
fi

log "Removing runner scale set..."
helm uninstall "$ARC_RUNNER_RELEASE" -n "$ARC_RUNNER_NAMESPACE" 2>/dev/null || true
log "Removing ARC controller..."
helm uninstall "$ARC_CONTROLLER_RELEASE" -n "$ARC_SYSTEM_NAMESPACE" 2>/dev/null || true

if [[ "$REMOVE_K3S" == "true" ]]; then
  if [[ -x /usr/local/bin/k3s-uninstall.sh ]]; then
    log "Removing k3s..."
    /usr/local/bin/k3s-uninstall.sh
  else
    error "k3s uninstall script not found; skipping."
  fi
fi

log "Done."
