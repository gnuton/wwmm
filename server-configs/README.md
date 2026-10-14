# server-configs

Scripts to install a single-node **k3s** Kubernetes cluster on this machine
and run GitHub Actions self-hosted runners on it via **Actions Runner
Controller (ARC)**. Runners are ephemeral: ARC scales them up on demand and
removes them when jobs finish. Each runner includes a Docker-in-Docker
sidecar, so jobs can run `docker` commands.

Default target: `https://github.com/Booild-com` (override with
`GITHUB_CONFIG_URL`).

## What gets installed

| Component | Details |
| --- | --- |
| k3s | Single-node server (control-plane + worker) |
| Helm 3 | Installed if missing |
| ARC controller | `arc-systems` namespace |
| Runner scale set | `arc-runners` namespace, max 4 / min 0 runners, Docker-in-Docker |

## Prerequisites

- Ubuntu/Debian-based Linux with `sudo` access (the invoking user must be in the `sudo` group).
- Internet access for `get.k3s.io`, Helm, and the GitHub Container Registry.
- A GitHub token with runner registration permissions (see [GitHub token](#github-token)).

## Quick start

The easiest path is to run the interactive bootstrap as your normal user:

```bash
cd /home/gnuton/GITonio/server-configs
./scripts/bootstrap.sh
```

It requests the required `admin:org` scope (browser/device step), then
installs everything with `sudo`.

Manual equivalent:

```bash
# 1. Install k3s + Helm
sudo ./scripts/install-k3s.sh

# 2. Install ARC + runner scale set
GITHUB_TOKEN=ghp_xxx sudo -E ./scripts/install-arc.sh

# Or do both:
GITHUB_TOKEN=ghp_xxx sudo -E ./scripts/install-all.sh
```

The scripts re-exec themselves with `sudo` if you forget it; running with
`sudo` keeps the token visible via `-E`.

## One-command install

```bash
GITHUB_TOKEN=ghp_xxx sudo -E ./scripts/install-all.sh
```

## Step-by-step install

### 1. k3s

```bash
sudo ./scripts/install-k3s.sh
```

This installs k3s, waits for the node to become `Ready`, writes a kubeconfig
to `$HOME/.kube/config` for the invoking user, and installs Helm 3 if
missing.

Verify:

```bash
kubectl get nodes -o wide
helm version
```

### 2. Actions Runner Controller + runner scale set

Create a token first (see [GitHub token](#github-token)), then:

```bash
GITHUB_TOKEN=ghp_xxx sudo -E ./scripts/install-arc.sh
```

Override any knob via environment variables (see
[Configuration](#configuration)):

```bash
GITHUB_CONFIG_URL=https://github.com/your-org \
ARC_MAX_RUNNERS=8 \
ARC_RUNNER_NAME=team-runners \
GITHUB_TOKEN=ghp_xxx \
sudo -E ./scripts/install-arc.sh
```

Verify:

```bash
kubectl get pods -A | grep -E 'arc|runner'
kubectl get autoscalingrunnerset -A
kubectl get pods -n arc-runners
```

Controller and runner pods should be `Running`; runner pods only appear when a
job is assigned.

## Configuration

Environment variables (all optional unless noted):

| Variable | Default | Description |
| --- | --- | --- |
| `K3S_CHANNEL` | `stable` | k3s release channel |
| `K3S_EXEC` | _empty_ | Extra arguments passed to the k3s server |
| `GITHUB_CONFIG_URL` | `https://github.com/Booild-com` | Repository, organization, or enterprise URL that owns the runners |
| `GITHUB_TOKEN` | (from `gh auth token`) | Token with runner registration permissions |
| `ARC_CONTROLLER_RELEASE` | `arc` | Helm release name for the controller |
| `ARC_SYSTEM_NAMESPACE` | `arc-systems` | Namespace for controller pods |
| `ARC_RUNNER_RELEASE` | `arc-runner-set` | Helm release name for the runner set |
| `ARC_RUNNER_NAMESPACE` | `arc-runners` | Namespace for runner pods |
| `ARC_RUNNER_NAME` | `arc-runner-set` | Scale set name; this is the `runs-on` value in workflows |
| `ARC_GITHUB_SECRET` | `<release>-github-config-secret` | Name of the Kubernetes Secret holding the GitHub token |
| `ARC_CHART_VERSION` | _empty_ (latest) | Pin ARC Helm chart version for reproducible installs |
| `ARC_MAX_RUNNERS` | `4` | Maximum concurrent runners |
| `ARC_MIN_RUNNERS` | `0` | Always-on idle runners |
| `REMOVE_K3S` | `false` | Also remove k3s during uninstall |

## GitHub token

Registering org-level self-hosted runners requires a token with permission
to manage them:

- **Classic PAT**: scopes `admin:org` and `repo`.
- **Fine-grained PAT**: organization permission **Self-hosted runners: Read and
  write** (and repository access as needed).

If you are already logged in with the GitHub CLI (`gh auth login`), the
script falls back to `gh auth token`, but `gh`'s default scopes may not
include `admin:org`. Exporting `GITHUB_TOKEN` explicitly is recommended.

## Using the runners in a workflow

```yaml
name: CI
on: [push, pull_request]

jobs:
  build:
    # Use the scale set name (ARC_RUNNER_NAME) as runs-on.
    runs-on: arc-runner-set
    steps:
      - uses: actions/checkout@v4
      - name: Build with Docker
        run: |
          docker version
          docker build -t example .
```

Labels applied to the scale set: `self-hosted`, `linux`, `x64`, `k3s`. You
can reference them in workflows, e.g. `runs-on: [self-hosted, k3s]`.

## Docker in runners

`containerMode.type=dind` is enabled, so every runner pod gets a
privileged Docker-in-Docker sidecar exposed over
`unix:///var/run/docker.sock`. Jobs can use `docker` commands directly
without installing Docker on the host. Runners are isolated per job.

## Installing for another account or organization

Re-run the ARC step with a different URL and (optionally) a different scale
set name so it does not collide:

```bash
GITHUB_CONFIG_URL=https://github.com/other-org \
ARC_RUNNER_NAME=other-org-runners \
GITHUB_TOKEN=ghp_xxx \
sudo -E ./scripts/install-arc.sh
```

You can install multiple scale sets on the same cluster (one per entity).

## Repairing

If the ARC listener shows a `409 Conflict` / stale-session error (for example
after a partially failed install), run:

```bash
sudo ./scripts/fix-arc.sh
```

It uninstalls/reinstalls the scale set, waits for the old GitHub session to
expire, and verifies the listener is online.

## Updating

k3s does not auto-update when installed with this method. To update it in
place:

```bash
sudo ./scripts/update-k3s.sh
```

This reruns the official installer on the configured channel (`K3S_CHANNEL`),
backs up the kubeconfig, and restores file permissions.

ARC/Helm charts are upgraded by rerunning:

```bash
GITHUB_TOKEN=ghp_xxx sudo -E ./scripts/install-arc.sh
```

Pin `ARC_CHART_VERSION` to keep chart versions fixed.

## Teardown

```bash
# Remove ARC only (controller + runner scale set):
sudo ./scripts/uninstall.sh

# Remove ARC and k3s:
REMOVE_K3S=true sudo ./scripts/uninstall.sh
```

To remove k3s manually: `/usr/local/bin/k3s-uninstall.sh`.

## Files

```
scripts/
  common.sh           # shared helpers
  install-k3s.sh      # k3s + Helm
  install-arc.sh      # ARC + runner scale set
  install-all.sh      # convenience entry point
  uninstall.sh        # teardown
```

## Troubleshooting

- **`cannot reach Kubernetes cluster`**: check
  `$HOME/.kube/config` or `/etc/rancher/k3s/k3s.yaml`, and that k3s is
  running (`systemctl status k3s`).
- **Helm OCI pull fails**: ensure the host can reach `ghcr.io`.
- **Token errors / 401-403**: verify the token has `admin:org` (classic) or
  the *Self-hosted runners: Read and write* fine-grained permission for the
  target org.
- **Docker permission denied in jobs**: confirm `containerMode.type=dind`
  was applied: `kubectl get autoscalingrunnerset -A -o yaml | grep -A2 containerMode`.
- **privileged pods blocked**: k3s allows privileged pods by default. If
  your setup enforces Pod Security Admission, set
  `podSecurityPolicy`/namespaces accordingly.
- **Runners never scale up**: the workflow's `runs-on` must exactly match
  `ARC_RUNNER_NAME` (default `arc-runner-set`).

## Security notes

- The GitHub token is stored in a Kubernetes Secret in the `arc-runners`
  namespace by Helm. Avoid sharing kubeconfig beyond trusted operators.
- Docker-in-Docker runners are privileged. Only point them at trusted
  repositories/organizations.
- Runner pods are ephemeral and wiped after each job.