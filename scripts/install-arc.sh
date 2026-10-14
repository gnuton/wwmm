#!/usr/bin/env bash
# Install Actions Runner Controller (ARC) + an autoscaling runner scale set
# on the k3s cluster, with Docker-in-Docker sidecars.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  exec sudo -E "$0" "$@"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "$SCRIPT_DIR/common.sh"

need kubectl
need helm

# Use the invoking user's kubeconfig when available, otherwise the system one.
if [[ -z "${KUBECONFIG:-}" ]]; then
  if [[ -f "$REAL_HOME/.kube/config" ]]; then
    export KUBECONFIG="$REAL_HOME/.kube/config"
  else
    export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
  fi
fi

kubectl get nodes >/dev/null || { error "cannot reach Kubernetes cluster (KUBECONFIG=$KUBECONFIG)"; exit 1; }

# ---- Configuration (override via environment) ----
GITHUB_CONFIG_URL="${GITHUB_CONFIG_URL:-https://github.com/Booild-com}"
ARC_CONTROLLER_RELEASE="${ARC_CONTROLLER_RELEASE:-arc}"
ARC_RUNNER_RELEASE="${ARC_RUNNER_RELEASE:-arc-runner-set}"
ARC_SYSTEM_NAMESPACE="${ARC_SYSTEM_NAMESPACE:-arc-systems}"
ARC_RUNNER_NAMESPACE="${ARC_RUNNER_NAMESPACE:-arc-runners}"
ARC_RUNNER_NAME="${ARC_RUNNER_NAME:-arc-runner-set}"
ARC_MAX_RUNNERS="${ARC_MAX_RUNNERS:-4}"
ARC_MIN_RUNNERS="${ARC_MIN_RUNNERS:-0}"

# Resolve a GitHub token: explicit env first, then the invoking user's gh CLI.
if [[ -z "${GITHUB_TOKEN:-}" ]]; then
  if [[ "$REAL_USER" != "root" ]]; then
    GITHUB_TOKEN="$(runuser -u "$REAL_USER" -- gh auth token 2>/dev/null || true)"
  fi
fi
if [[ -z "${GITHUB_TOKEN:-}" ]]; then
  error "GITHUB_TOKEN is required."
  error "Export a PAT with runner registration permissions (org admin for org-level runners),"
  error "or 'gh auth login' as $REAL_USER before running this script."
  exit 1
fi

log "GitHub config URL : $GITHUB_CONFIG_URL"
log "Controller release: $ARC_CONTROLLER_RELEASE ($ARC_SYSTEM_NAMESPACE)"
log "Runner set release: $ARC_RUNNER_RELEASE ($ARC_RUNNER_NAMESPACE)"
log "Runner set name   : $ARC_RUNNER_NAME (min=$ARC_MIN_RUNNERS max=$ARC_MAX_RUNNERS, dind)"

# 1. Controller (cluster-scoped operator).
log "Installing/upgrading ARC controller..."
helm upgrade --install "$ARC_CONTROLLER_RELEASE" \
  --namespace "$ARC_SYSTEM_NAMESPACE" --create-namespace \
  oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller

log "Waiting for controller deployments to become ready..."
for dep in $(kubectl get deploy -n "$ARC_SYSTEM_NAMESPACE" -o name 2>/dev/null); do
  kubectl rollout status "$dep" -n "$ARC_SYSTEM_NAMESPACE" --timeout=300s
done

# 2. Runner scale set.
log "Installing/upgrading runner scale set..."
helm upgrade --install "$ARC_RUNNER_RELEASE" \
  --namespace "$ARC_RUNNER_NAMESPACE" --create-namespace \
  --set "githubConfigUrl=$GITHUB_CONFIG_URL" \
  --set "githubConfigSecret.github_token=$GITHUB_TOKEN" \
  --set "maxRunners=$ARC_MAX_RUNNERS" \
  --set "minRunners=$ARC_MIN_RUNNERS" \
  --set "runnerScaleSetName=$ARC_RUNNER_NAME" \
  --set "containerMode.type=dind" \
  --set "scaleSetLabels[0]=self-hosted" \
  --set "scaleSetLabels[1]=linux" \
  --set "scaleSetLabels[2]=x64" \
  --set "scaleSetLabels[3]=k3s" \
  oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set

log "ARC install complete."
log ""
log "Runner pods are created on demand. Check status with:"
log "  kubectl get pods -n $ARC_RUNNER_NAMESPACE"
log "  kubectl get autoscalingrunnerset -A"
log ""
log "Use this in workflows:"
log "  runs-on: $ARC_RUNNER_NAME"
log ""
log "Docker is available inside jobs via a Docker-in-Docker sidecar (privileged)."
