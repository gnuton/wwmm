#!/usr/bin/env bash
# Shared helpers for server-configs Kubernetes/runner scripts.
set -euo pipefail

REAL_USER="${SUDO_USER:-root}"
if [[ "$REAL_USER" != "root" && ! "$REAL_USER" =~ ^[A-Za-z_][A-Za-z0-9_-]*$ ]]; then
  echo "ERROR: unsafe SUDO_USER value: $REAL_USER" >&2
  exit 1
fi
if [[ "$REAL_USER" == "root" ]]; then
  REAL_HOME="/root"
else
  REAL_HOME="$(getent passwd "$REAL_USER" | cut -d: -f6)"
  if [[ -z "$REAL_HOME" ]]; then
    echo "ERROR: unable to resolve home for $REAL_USER" >&2
    exit 1
  fi
fi

log()   { printf '[%s] %s\n' "$(date -Is)" "$*"; }
error() { printf 'ERROR: %s\n' "$*" >&2; }
need()  { command -v "$1" >/dev/null 2>&1 || { error "required command not found: $1"; exit 1; }; }
have()  { command -v "$1" >/dev/null 2>&1; }
