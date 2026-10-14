#!/usr/bin/env bash
# User-run entry point: refreshes GitHub scopes then installs k3s + ARC runners.
# Run this directly as your normal user (NOT with sudo):
#   ./scripts/bootstrap.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
USER_NAME="$(id -un)"
USER_HOME="$HOME"

log() { printf '[%s] %s\n' "$(date -Is)" "$*"; }
error() { printf 'ERROR: %s\n' "$*" >&2; }
need() { command -v "$1" >/dev/null 2>&1 || { error "required command not found: $1"; exit 1; }; }

need gh
need sudo
need git

log "Requesting admin:org scope for GitHub (a browser/device step will follow)..."
gh auth refresh --hostname github.com --scopes admin:org

log "Reading GitHub token from gh CLI..."
GITHUB_TOKEN="$(gh auth token)"
if [[ -z "$GITHUB_TOKEN" ]]; then
  error "failed to read a GitHub token from gh auth"
  exit 1
fi

log "Installing k3s + ARC runners (sudo will prompt for your password)..."
cd "$SCRIPT_DIR/.."
GITHUB_TOKEN="$GITHUB_TOKEN" sudo -E "$SCRIPT_DIR/install-all.sh"

log "Verifying installation..."
KUBECONFIG="$USER_HOME/.kube/config" kubectl get nodes -o wide || true
KUBECONFIG="$USER_HOME/.kube/config" kubectl get pods -A | grep -E 'arc|runner' || true
KUBECONFIG="$USER_HOME/.kube/config" kubectl get autoscalingrunnerset -A || true

log "Done. Use 'runs-on: arc-runner-set' (default) in your workflows."