#!/usr/bin/env bash
# Change Home Assistant user password inside the running pod
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"

need kubectl

# Use the invoking user's kubeconfig when available, otherwise the system one.
if [[ -z "${KUBECONFIG:-}" ]]; then
  if [[ -f "$REAL_HOME/.kube/config" ]]; then
    export KUBECONFIG="$REAL_HOME/.kube/config"
  else
    export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
  fi
fi

kubectl get nodes >/dev/null || { error "cannot reach Kubernetes cluster (KUBECONFIG=$KUBECONFIG)"; exit 1; }

HA_NAMESPACE="${HA_NAMESPACE:-homeassistant}"
HA_POD="${HA_POD:-home-assistant-0}"
HA_CONFIG_DIR="${HA_CONFIG_DIR:-/config}"

if [[ $# -lt 2 ]]; then
  error "Usage: $0 <username> <new_password>"
  error "Example: $0 admin mynewpassword"
  exit 1
fi

USERNAME="$1"
NEW_PASSWORD="$2"

if ! kubectl get pod "$HA_POD" -n "$HA_NAMESPACE" >/dev/null 2>&1; then
  error "Pod $HA_POD not found in namespace $HA_NAMESPACE"
  error "List pods with: kubectl get pods -n $HA_NAMESPACE"
  exit 1
fi

log "Changing password for user '$USERNAME' in pod $HA_POD ($HA_NAMESPACE)..."
kubectl exec -it -n "$HA_NAMESPACE" "$HA_POD" -- \
  python3 -m homeassistant --script auth --config "$HA_CONFIG_DIR" change_password "$USERNAME" "$NEW_PASSWORD"

log "Done. You can now log in with $USERNAME and the new password."
