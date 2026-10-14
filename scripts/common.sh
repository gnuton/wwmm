#!/usr/bin/env bash
# Shared helpers for server-configs Kubernetes/runner scripts.
set -euo pipefail

REAL_USER="${SUDO_USER:-root}"
if [[ "$REAL_USER" == "root" ]]; then
  REAL_HOME="/root"
else
  REAL_HOME="$(getent passwd "$REAL_USER" | cut -d: -f6)"
fi

log()   { printf '[%s] %s\n' "$(date -Is)" "$*"; }
error() { printf 'ERROR: %s\n' "$*" >&2; }
need()  { command -v "$1" >/dev/null 2>&1 || { error "required command not found: $1"; exit 1; }; }
have()  { command -v "$1" >/dev/null 2>&1; }
