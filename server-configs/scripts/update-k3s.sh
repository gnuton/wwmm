#!/usr/bin/env bash
# Update k3s in place (binary + bundled components). Safe to rerun.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"

K3S_CHANNEL="${K3S_CHANNEL:-stable}"
KUBECONFIG=/etc/rancher/k3s/k3s.yaml
export KUBECONFIG

if [[ -f "$KUBECONFIG" ]]; then
  backup="/root/k3s.yaml.bak.$(date +%Y%m%d%H%M%S)"
  cp "$KUBECONFIG" "$backup"
  log "Backed up kubeconfig to $backup"
fi

log "Updating k3s (channel=${K3S_CHANNEL})..."
curl -sfL https://get.k3s.io | INSTALL_K3S_CHANNEL="$K3S_CHANNEL" sh -

log "Waiting for node to return to Ready..."
for _ in $(seq 1 60); do
  if kubectl get nodes 2>/dev/null | grep -q ' Ready '; then
    break
  fi
  sleep 5
done
kubectl get nodes -o wide || true

if [[ -f "$KUBECONFIG" ]]; then
  chown root:root "$KUBECONFIG"
  chmod 600 "$KUBECONFIG"
fi

# Refresh the invoking user's kubeconfig copy.
if [[ "$REAL_USER" != "root" && -f "$KUBECONFIG" ]]; then
  install -d -o "$REAL_USER" -g "$REAL_USER" "$REAL_HOME/.kube"
  cp "$KUBECONFIG" "$REAL_HOME/.kube/config"
  chown "$REAL_USER:$REAL_USER" "$REAL_HOME/.kube/config"
  chmod 600 "$REAL_HOME/.kube/config"
fi

log "k3s updated. Current version:"
k3s --version | head -n1
