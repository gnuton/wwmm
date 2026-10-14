#!/usr/bin/env bash
# Install a single-node k3s server and Helm on this machine.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"

K3S_CHANNEL="${K3S_CHANNEL:-stable}"
K3S_EXEC="${K3S_EXEC:-}"
if [[ -z "${KUBECONFIG:-}" ]]; then
  KUBECONFIG=/etc/rancher/k3s/k3s.yaml
fi

if have k3s; then
  log "k3s already installed: $(k3s --version | head -n1)"
else
  log "Installing k3s (channel=${K3S_CHANNEL})..."
  if [[ -n "$K3S_EXEC" ]]; then
    curl -sfL https://get.k3s.io | INSTALL_K3S_CHANNEL="$K3S_CHANNEL" INSTALL_K3S_EXEC="$K3S_EXEC" sh -
  else
    curl -sfL https://get.k3s.io | INSTALL_K3S_CHANNEL="$K3S_CHANNEL" sh -
  fi
fi

export KUBECONFIG

# Lock down the cluster-admin kubeconfig on disk.
if [[ -f /etc/rancher/k3s/k3s.yaml ]]; then
  chown root:root /etc/rancher/k3s/k3s.yaml
  chmod 600 /etc/rancher/k3s/k3s.yaml
fi

# Wait for the API / node to become ready.
log "Waiting for k3s node to become Ready..."
for _ in $(seq 1 60); do
  if kubectl get nodes >/dev/null 2>&1; then
    break
  fi
  sleep 5
done
kubectl get nodes -o wide || true

# Give the non-root invoking user a usable kubeconfig.
if [[ "$REAL_USER" != "root" && -f /etc/rancher/k3s/k3s.yaml ]]; then
  install -d -o "$REAL_USER" -g "$REAL_USER" "$REAL_HOME/.kube"
  cp /etc/rancher/k3s/k3s.yaml "$REAL_HOME/.kube/config"
  chown "$REAL_USER:$REAL_USER" "$REAL_HOME/.kube/config"
  chmod 600 "$REAL_HOME/.kube/config"
  log "kubeconfig written to $REAL_HOME/.kube/config"
fi

if ! have helm; then
  log "Installing Helm 3..."
  curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
fi

log "k3s and Helm are ready."
log "Try: KUBECONFIG=$REAL_HOME/.kube/config kubectl get nodes"
