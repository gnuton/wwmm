#!/usr/bin/env bash
# Detect and repair ARC runner-scale-set session conflicts and stale listeners.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"

need kubectl
need helm

# Configuration (override via environment, must match install-arc.sh)
ARC_CONTROLLER_RELEASE="${ARC_CONTROLLER_RELEASE:-arc}"
ARC_RUNNER_RELEASE="${ARC_RUNNER_RELEASE:-arc-runner-set}"
ARC_SYSTEM_NAMESPACE="${ARC_SYSTEM_NAMESPACE:-arc-systems}"
ARC_RUNNER_NAMESPACE="${ARC_RUNNER_NAMESPACE:-arc-runners}"
SYSTEM_NAMESPACE="$ARC_SYSTEM_NAMESPACE"
RUNNER_NAMESPACE="$ARC_RUNNER_NAMESPACE"

if [[ -z "${KUBECONFIG:-}" ]]; then
  if [[ -f "$REAL_HOME/.kube/config" ]]; then
    export KUBECONFIG="$REAL_HOME/.kube/config"
  else
    export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
  fi
fi

kubectl get nodes >/dev/null || { error "cannot reach Kubernetes cluster"; exit 1; }

listener_pod() {
  kubectl get pods -n "$SYSTEM_NAMESPACE" \
    -l 'app.kubernetes.io/component=runner-scale-set-listener' \
    -o jsonpath='{.items[0].metadata.name}' 2>/dev/null || true
}

conflict_detected() {
  local pod
  pod="$(listener_pod)"
  [[ -n "$pod" ]] || return 1
  kubectl logs -n "$SYSTEM_NAMESPACE" "pod/$pod" 2>/dev/null \
    | tail -n 100 \
    | grep -Eq '409 Conflict|RunnerScaleSetSessionConflictException' 
}

listener_ready() {
  local pod
  pod="$(listener_pod)"
  [[ -n "$pod" ]] || return 1
  kubectl get pod -n "$SYSTEM_NAMESPACE" "$pod" \
    -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null | grep -qx True
}

wait_for_listener() {
  local waited=0
  while (( waited < 120 )); do
    if listener_ready; then
      return 0
    fi
    sleep 5
    waited=$((waited + 5))
  done
  return 1
}

log "Checking ARC listener health..."
if listener_ready && ! conflict_detected; then
  log "ARC listener looks healthy ($(listener_pod)). No repair needed."
  kubectl get autoscalingrunnerset -A || true
  exit 0
fi

if conflict_detected; then
  log "Detected stale session conflict on listener: $(listener_pod)"
fi
if ! listener_ready; then
  log "Listener is not Ready."
fi

log "Repairing runner scale set (this may take ~90 seconds)..."
helm uninstall "$ARC_RUNNER_RELEASE" -n "$RUNNER_NAMESPACE" --wait 2>/dev/null || true
kubectl delete pod -n "$SYSTEM_NAMESPACE" \
  -l 'app.kubernetes.io/component=runner-scale-set-listener' \
  --ignore-not-found >/dev/null 2>&1 || true

log "Waiting for the GitHub session to expire..."
for _ in $(seq 1 9); do
  sleep 10
  if ! conflict_detected; then
    break
  fi
done

log "Reinstalling runner scale set..."
"$SCRIPT_DIR/install-arc.sh"

if ! wait_for_listener; then
  error "Listener did not become Ready within 120s."
  kubectl get pods -n "$SYSTEM_NAMESPACE" || true
  exit 1
fi

if conflict_detected; then
  error "Session conflict persists. Wait a few minutes and rerun this script."
  exit 1
fi

log "Repair successful. Listener: $(listener_pod)"
log ""
log "Run a workflow with 'runs-on: arc-runner-set' and verify a runner pod starts:"
log "  kubectl get pods -n $RUNNER_NAMESPACE -w"