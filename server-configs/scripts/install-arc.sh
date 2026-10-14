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
ARC_GITHUB_SECRET="${ARC_GITHUB_SECRET:-${ARC_RUNNER_RELEASE}-github-config-secret}"
ARC_CHART_VERSION="${ARC_CHART_VERSION:-}"

# Convenience aliases used internally.
RUNNER_NAMESPACE="$ARC_RUNNER_NAMESPACE"
SYSTEM_NAMESPACE="$ARC_SYSTEM_NAMESPACE"

# Validate untrusted-ish configuration inputs before using them in YAML/args.
for var in ARC_CONTROLLER_RELEASE ARC_RUNNER_RELEASE ARC_RUNNER_NAME ARC_GITHUB_SECRET; do
  value="${!var}"
  if [[ ! "$value" =~ ^[A-Za-z0-9._-]+$ ]]; then
    error "invalid value for $var: $value"
    exit 1
  fi
done
if [[ ! "$GITHUB_CONFIG_URL" =~ ^https://github\.com/ ]]; then
  error "GITHUB_CONFIG_URL must point to https://github.com/..."
  exit 1
fi
if [[ ! "$ARC_MAX_RUNNERS" =~ ^[0-9]+$ || ! "$ARC_MIN_RUNNERS" =~ ^[0-9]+$ ]]; then
  error "ARC_MAX_RUNNERS and ARC_MIN_RUNNERS must be non-negative integers"
  exit 1
fi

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
log "GitHub secret     : $ARC_GITHUB_SECRET"

HELM_VERSION_ARGS=()
if [[ -n "$ARC_CHART_VERSION" ]]; then
  HELM_VERSION_ARGS=(--version "$ARC_CHART_VERSION")
fi

# 1. Controller (cluster-scoped operator).
log "Installing/upgrading ARC controller..."
helm upgrade --install "$ARC_CONTROLLER_RELEASE" \
  --namespace "$ARC_SYSTEM_NAMESPACE" --create-namespace \
  "${HELM_VERSION_ARGS[@]}" \
  oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller

log "Waiting for controller deployments to become ready..."
for dep in $(kubectl get deploy -n "$ARC_SYSTEM_NAMESPACE" -o name 2>/dev/null); do
  kubectl rollout status "$dep" -n "$ARC_SYSTEM_NAMESPACE" --timeout=300s
done

# Create the GitHub credentials as a Kubernetes Secret before installing the
# scale set, so the token never appears in Helm's argv/release values.
log "Ensuring namespace and GitHub secret..."
kubectl create namespace "$RUNNER_NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -
# Store the token base64-encoded so it is not passed on argv or as raw YAML.
token_b64="$(printf '%s' "$GITHUB_TOKEN" | base64 -w0)"
kubectl apply -f - <<EOF
apiVersion: v1
kind: Secret
metadata:
  name: $ARC_GITHUB_SECRET
  namespace: $RUNNER_NAMESPACE
type: Opaque
data:
  github_token: $token_b64
EOF
# Do not keep the token in this process any longer than necessary.
unset GITHUB_TOKEN token_b64

# 2. Runner scale set.
log "Installing/upgrading runner scale set..."
helm upgrade --install "$ARC_RUNNER_RELEASE" \
  --namespace "$RUNNER_NAMESPACE" --create-namespace \
  "${HELM_VERSION_ARGS[@]}" \
  --set "githubConfigUrl=$GITHUB_CONFIG_URL" \
  --set "githubConfigSecret=$ARC_GITHUB_SECRET" \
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
