# Windsor CLI GitHub Action

[![OpenSSF Scorecard](https://api.securityscorecards.dev/projects/github.com/windsorcli/action/badge)](https://scorecard.dev/viewer/?uri=github.com/windsorcli/action)

This GitHub Action installs and configures the Windsor CLI for use in GitHub Actions workflows.

## Inputs

### `ref`
- **Description**: The [`windsorcli/cli`](https://github.com/windsorcli/cli) ref to install. A version tag downloads that release, and `nightly` downloads the latest build from `main`. The action builds a branch, another tag, or a full 40-character commit SHA from source, which needs Go on the runner. A short SHA does not work. GitHub also serves commits from forks and unmerged pull requests through the `windsorcli/cli` URL, so copy a SHA only from the history of `windsorcli/cli`.
- **Required**: No
- **Default**: Latest stable release
- **Example**: `v1.0.0`, `nightly`, `main`, `2f761c8b6314a8062a80f6ea43fcbb9d494aa9f7`

### `context`
- **Description**: The context to use for Windsor CLI commands
- **Required**: No
- **Default**: `"local"`
- **Example**: `"production"`, `"staging"`

### `workdir`
- **Description**: The working directory for Windsor CLI commands
- **Required**: No
- **Default**: `""` (current directory)
- **Example**: `".windsor/.tf_modules/cluster/talos"`

### `install-only`
- **Description**: Only install the CLI without initializing context or injecting environment variables
- **Required**: No
- **Default**: `"false"`

### `inject-secrets`
- **Description**: Whether to inject decrypted secrets into environment variables
- **Required**: No
- **Default**: `"false"`

## Usage

```yaml
steps:
  - name: Install Windsor CLI
    uses: windsorcli/action@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
    with:
      ref: v1.0.0
      context: local
      workdir: .windsor/.tf_modules/cluster/talos
```

## Sub-actions

Install the CLI first, either with the root action above or `install-only: true` if you don't need context init or env injection. After that, these sub-actions wrap common windsor commands, so a workflow doesn't need to hand-write `run: windsor ...` steps. Each one:

- Expects `windsor` already on PATH — it doesn't install the CLI itself, and fails fast with an actionable message if it can't find one.
- Takes an optional `workdir` input, resolved the same way as the root action's.
- Emits a `context` output (the value of `windsor get context` after the command runs), so a later step can label an artifact or log line without an extra call.

### `windsorcli/action/up`

Wraps `windsor up`.

| Input | Description |
| --- | --- |
| `wait` | Wait for kustomizations to be ready (`--wait`). No effect on CLI v0.10.0 and later |
| `vm-driver` | `--vm-driver` |
| `platform` | `--platform` |
| `blueprint` | `--blueprint` |
| `set` | Config overrides, one `key=value` per line, repeated as `--set` |

```yaml
- uses: windsorcli/action/up@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    wait: true
    set: |
      cluster.workers.count=3
```

### `windsorcli/action/apply`

Wraps `windsor apply`. `terraform-component` and `kustomize-name` each scope to one layer (matching `windsor apply terraform <component>` and `windsor apply kustomize <name>`) and can't be combined. Neither accepts `wait` or `prune` — `apply terraform` has no such flags.

| Input | Description |
| --- | --- |
| `wait` | Wait for kustomizations to be ready (`--wait`). No effect on CLI v0.10.0 and later |
| `prune` | Remove kustomizations the blueprint no longer declares (`--prune`) |
| `terraform-component` | Scope to one terraform component |
| `kustomize-name` | Scope to one kustomization |

```yaml
- uses: windsorcli/action/apply@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    wait: true
    prune: true
```

### `windsorcli/action/destroy`

Wraps `windsor destroy`. `confirm` is required: `windsor destroy` always asks for confirmation, and CI has no TTY to answer it. Passing `confirm` is the non-interactive equivalent of typing the expected token at the prompt.

| Input | Description |
| --- | --- |
| `confirm` | **Required.** Context or component name to confirm destruction |
| `component` | Destroy a single component instead of everything |
| `layer` | Scope to one layer: `""` (both), `terraform`, or `kustomize` |
| `continue` | Continue past per-component failures and report a summary (`--continue`, layer-wide only) |

```yaml
- uses: windsorcli/action/destroy@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    confirm: staging # the name of the current context
```

### `windsorcli/action/bootstrap`

Wraps `windsor bootstrap`. `yes` is required for the same reason `destroy`'s `confirm` is: `windsor bootstrap` prompts for confirmation and can't tell a non-interactive caller from an interactive one.

| Input | Description |
| --- | --- |
| `yes` | **Required.** Skip confirmation prompts (`--yes`) — pass `"true"` to proceed non-interactively |
| `context` | Context to bootstrap (defaults to the current context) |
| `platform` | `--platform` |
| `blueprint` | `--blueprint` (OCI reference) |
| `set` | Config overrides, one `key=value` per line, repeated as `--set` |

```yaml
- uses: windsorcli/action/bootstrap@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    context: staging
    platform: aws
    blueprint: oci://ghcr.io/myorg/blueprint:v1.0.0
    yes: true
```

### `windsorcli/action/check`

Wraps `windsor check` — verifies required tools and cloud credentials. Takes only `workdir`.

```yaml
- uses: windsorcli/action/check@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
```

### `windsorcli/action/cloud-auth`

Authenticates to OIDC-based clouds only: aws, azure, gcp. Detects the context's platform via `windsor get contexts`, or use it directly with the `platform` input if the caller already knows it (e.g. from its own build matrix) — this skips the detection lookup entirely. Either way, it then authenticates using the matching action:

| Platform | Uses |
| --- | --- |
| `aws` | [`aws-actions/configure-aws-credentials`](https://github.com/aws-actions/configure-aws-credentials) |
| `azure` | [`azure/login`](https://github.com/Azure/login) and [`azure/use-kubelogin`](https://github.com/Azure/use-kubelogin) |
| `gcp` | [`google-github-actions/auth`](https://github.com/google-github-actions/auth) and the `gke-gcloud-auth-plugin` component |

A platform that needs no cloud credentials (`none`, `docker`, `incus`, `metal`, `hyperv`, `vsphere`, `proxmox`) is a no-op. `hetzner` fails: it has no OIDC. Set `HCLOUD_TOKEN` directly in your workflow instead — see the recipe below.

An unrecognized platform fails. A missing required input also fails. Both fail immediately, not later as an opaque auth error.

You still supply your own OIDC and credential values — the same ones you'd pass to the upstream action directly. This only removes the per-platform `if:` branching. You still need OIDC trust set up on the cloud side.

Short-lived credentials expire. Call this action again later in a long job to refresh them.

| Input | Description |
| --- | --- |
| `platform` | Skip detection, use this platform directly |
| `aws-role-arn`, `aws-region` | Required for `aws` |
| `azure-client-id`, `azure-tenant-id`, `azure-subscription-id` | Required for `azure` |
| `azure-kubelogin-version` | `kubelogin` version. Default: a pinned release. `azure` only. |
| `azure-refresh-federated-token` | Keep kubelogin's federated-token file fresh. Default: `true`. Set `false` to skip. `azure` only. See [Refreshing kubelogin's Azure token on a long job](#refreshing-kubelogins-azure-token-on-a-long-job). |
| `gcp-workload-identity-provider`, `gcp-service-account` | Required for `gcp` |
| `gcp-project-id` | Optional (`gcp` only) |

```yaml
- uses: windsorcli/action/cloud-auth@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    aws-role-arn: ${{ vars.AWS_ROLE_ARN }}
    aws-region: ${{ vars.AWS_REGION }}
    azure-client-id: ${{ vars.AZURE_CLIENT_ID }}
    azure-tenant-id: ${{ vars.AZURE_TENANT_ID }}
    azure-subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}
    gcp-workload-identity-provider: ${{ vars.GCP_WORKLOAD_IDENTITY_PROVIDER }}
    gcp-service-account: ${{ vars.GCP_SERVICE_ACCOUNT }}
```

Only the inputs for your platform are required. Leave the rest blank.

For `azure`, the action also keeps kubelogin's federated token fresh. kubelogin's `workloadidentity` mode reads GitHub's short-lived OIDC token (about 5 minutes) from a file and does not refresh it. See [Refreshing kubelogin's Azure token on a long job](#refreshing-kubelogins-azure-token-on-a-long-job).

### `windsorcli/action/kubeconfig`

Regenerates the local kubeconfig for an already-provisioned cluster. `windsor env` points `KUBECONFIG` at a fixed path, but only writes its contents when the cluster-creating Terraform component applies. A `destroy` job split out from `bootstrap`, running on its own runner, never ran that apply — it starts with no kubeconfig at all. This fetches one, given `cloud-auth` already authenticated in the same job:

| Platform | Uses |
| --- | --- |
| `aws` | `aws eks update-kubeconfig` |
| `azure` | `az aks get-credentials`, then `kubelogin convert-kubeconfig` |
| `gcp` | `gcloud container clusters get-credentials` |

`hetzner` and the no-auth platforms (`none`, `docker`, `incus`, `metal`, `hyperv`, `vsphere`, `proxmox`) are a no-op. Hetzner has no managed control-plane API to fetch credentials from.

Detection and validation work the same way as `cloud-auth`. `platform` skips the `windsor get contexts` lookup. An unrecognized platform fails, and a missing required input fails immediately rather than as an opaque CLI error later. This action doesn't obtain cloud credentials itself — run `cloud-auth` first in the same job.

| Input | Description |
| --- | --- |
| `platform` | Skip detection, use this platform directly |
| `aws-cluster-name`, `aws-region` | Required for `aws` |
| `azure-resource-group`, `azure-cluster-name` | Required for `azure` |
| `azure-kubelogin-mode` | `kubelogin` conversion mode. Default: `workloadidentity`. Empty skips conversion. `azure` only. |
| `gcp-cluster-name`, `gcp-region`, `gcp-project-id` | Required for `gcp`; `gcp-region` also accepts a zone. |

```yaml
- uses: windsorcli/action/cloud-auth@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    aws-role-arn: ${{ vars.AWS_ROLE_ARN }}
    aws-region: ${{ vars.AWS_REGION }}

- uses: windsorcli/action/kubeconfig@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    aws-cluster-name: ${{ vars.AWS_CLUSTER_NAME }}
    aws-region: ${{ vars.AWS_REGION }}
```

Cluster identity (name, resource group, project) isn't something `windsor` exposes today. It only exists as Terraform output on the cluster component. Pass it explicitly, the same way you already pass `cloud-auth`'s OIDC inputs — it's static per environment, not something to auto-detect.

### `windsorcli/action/plan-comment`

Runs `windsor plan --summary --no-color` and posts the result as a sticky PR comment. Later pushes update that same comment instead of piling up new ones. The comment is matched by a hidden marker keyed on the windsor context name, so a matrix of contexts each get their own comment on the same PR instead of overwriting each other.

Requires `permissions: pull-requests: write` on the calling job. It defaults to the triggering PR (`github.event.pull_request.number`), so it's meant for a `pull_request`-triggered workflow — pass `pr-number` to use it elsewhere. A failed `windsor plan` still gets posted, real error included, so reviewers can see what happened. The step then fails, so the job still goes red.

| Input | Description |
| --- | --- |
| `component` | Scope to a single component (both layers), like `windsor plan <component>` |
| `pr-number` | Override the PR number (defaults to `github.event.pull_request.number`) |
| `github-token` | Token used to read/write the comment (defaults to `github.token`) |

```yaml
permissions:
  pull-requests: write

steps:
  - uses: windsorcli/action/plan-comment@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
```

### `windsorcli/action/mirror`

Copies each tagged chart and image of the project into a registry. It runs `windsor show artifacts -o flux-mirror` and gives the output to `flux mirror sync --no-progress -`. [Flux Mirror](https://fluxcd.io/flux/cli-plugins/flux-mirror/) copies the charts to `charts-to` and each image to the mirror that `docker.registries` sets for its host.

The action uses the `flux` CLI on PATH. When there is none, it installs `flux-version`. It then installs the Flux Mirror plugin with `flux plugin install mirror@<mirror-version>`. Flux Mirror reads the registry credentials from the Docker config, so log in to each registry that needs auth (for example, with `docker/login-action`) before this step.

Use `push-host` when the runner reaches the registry at an address other than its name. For example, a Windsor workstation registry is `charts.test:5000` on its Docker network, but the runner pushes over plain HTTP to the container IP. The action puts `push-host` in place of the `charts-to` host at the start of each destination. Destinations on other hosts do not change.

| Input | Description |
| --- | --- |
| `charts-to` | The OCI registry and path that receives the charts (`--charts-to`). Required when the context pulls a chart. |
| `push-host` | Push to this `host:port` in place of the `charts-to` host. Needs `charts-to`. |
| `mirror-version` | Flux Mirror plugin version. Default: a pinned release. |
| `flux-version` | Flux CLI version to install when `flux` is not on PATH. Default: a pinned release. |

```yaml
- uses: windsorcli/action/mirror@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  with:
    charts-to: charts.test:5000/windsor
    push-host: ${{ steps.registry.outputs.ip }}:5000
```

### `windsorcli/action/matrix`

Computes a `strategy.matrix` from the `contexts/<name>/` directories in your project, for a job that runs something (plan, apply, bootstrap) against a collection of contexts. Unlike the sub-actions above, this doesn't need `windsor` on PATH — it reads `contexts/<name>/values.yaml` directly, so it can run as the first step of a job that only *then* decides which contexts to install `windsor` for.

With no inputs, the matrix is every context found. `contexts` and `platform` filter it further. `changed-since` switches to change-based selection: only contexts whose own `contexts/<name>/` directory changed since that ref, which needs enough checkout depth to reach it (`actions/checkout`'s default shallow clone usually isn't enough — use `fetch-depth: 0` or a depth that covers your base ref). `watch-paths` covers the gap that leaves: a shared Terraform module or Kustomize base can change without any `contexts/` file changing, so if a changed file starts with one of these prefixes, every context is included, not just ones with their own directory touched.

| Input | Description |
| --- | --- |
| `contexts` | Restrict to these context names, comma-separated |
| `platform` | Restrict to contexts with this platform |
| `changed-since` | A git ref. Only contexts changed since it (plus `watch-paths` matches) are included, instead of every context |
| `watch-paths` | Comma-separated path prefixes. A match brings every context back in, even ones with no `contexts/` change of their own |

Outputs `matrix` (the JSON object, `${{ fromJSON(...) }}` into `strategy.matrix`) and `count`.

```yaml
# nightly: apply everything
- uses: windsorcli/action/matrix@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  id: matrix

# PR: only plan what actually changed
- uses: windsorcli/action/matrix@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  id: matrix
  with:
    changed-since: ${{ github.event.pull_request.base.sha }}
    watch-paths: terraform/,kustomize/

- strategy:
    matrix: ${{ fromJSON(steps.matrix.outputs.matrix) }}
  # ... a step per context, using matrix.context / matrix.platform
```

Filtering is deliberately limited to name, platform, and path-based change detection — it doesn't encode cadence policy (nightly vs. PR, smoke vs. full, etc.). That belongs in your own workflow's `if:` conditions, built on top of this action's output.

## Examples

[`examples/bootstrap-and-destroy.yaml`](examples/bootstrap-and-destroy.yaml) — a full workflow chaining the root action, `cloud-auth`, and `bootstrap`/`destroy`. Manually triggered, and runs a matrix with one leg per cloud (aws, azure, gcp, hetzner) to stand up or tear down all four.

## Recipes

These patterns aren't worth a dedicated sub-action — copy the snippet into your own workflow instead.

### Authenticating to Hetzner

Hetzner has no OIDC. `cloud-auth` doesn't handle it, and there's no upstream login action to wrap. The token is a static secret — export it:

```yaml
- name: Configure Hetzner credentials
  run: echo "HCLOUD_TOKEN=${{ secrets.HCLOUD_TOKEN }}" >> "$GITHUB_ENV"
```

Unlike the OIDC-based inputs, this value never expires and never needs refreshing mid-job.

### Collecting a support bundle on failure

`windsor exec` runs any command with the project's environment already injected, so a diagnostics tool like [troubleshoot](https://troubleshoot.sh)'s `support-bundle` works with no extra setup:

```yaml
- name: Install support-bundle CLI
  if: failure() || cancelled()
  run: |
    curl -fsSL -o support-bundle.tar.gz \
      https://github.com/replicatedhq/troubleshoot/releases/download/v0.134.0/support-bundle_linux_amd64.tar.gz
    tar -xzf support-bundle.tar.gz support-bundle
    sudo install -m 0755 support-bundle /usr/local/bin/

- name: Collect support bundle
  if: failure() || cancelled()
  run: windsor exec -- support-bundle --interactive=false --output=bundle .github/support-bundle.yaml

- name: Upload support bundle
  if: failure() || cancelled()
  uses: actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a # v7.0.1
  with:
    name: support-bundle
    path: bundle.tar.gz
    if-no-files-found: warn
```

Adjust the download URL for your runner's OS/arch and pin whichever `support-bundle` version you want — [releases here](https://github.com/replicatedhq/troubleshoot/releases).

### Caching Terraform providers across runs

windsor never sets `TF_PLUGIN_CACHE_DIR` itself — it passes through whatever the environment already has to every `terraform` it runs. Set it yourself and cache the directory:

```yaml
- name: Set up Terraform provider cache
  run: |
    mkdir -p "$RUNNER_TEMP/tf-plugin-cache"
    echo "TF_PLUGIN_CACHE_DIR=$RUNNER_TEMP/tf-plugin-cache" >> "$GITHUB_ENV"

- uses: actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9 # v6.1.0
  with:
    path: ${{ runner.temp }}/tf-plugin-cache
    key: ${{ runner.os }}-tf-providers-${{ hashFiles('**/.terraform.lock.hcl') }}
    restore-keys: |
      ${{ runner.os }}-tf-providers-

- uses: windsorcli/action@5e79c64a5ea38ffa5ad79357b79cc597d10dd50c # v0.7.2
  # ... your windsor apply / up / etc. steps
```

If you don't commit `.terraform.lock.hcl` files, `hashFiles` resolves to an empty string and every run shares one cache keyed just by OS — still correct (Terraform verifies each provider's checksum before using it), just less precisely scoped than a lockfile-keyed cache.

### Refreshing kubelogin's Azure token on a long job

`kubelogin`'s `workloadidentity` mode reads a federated token from a file once. It does not refresh the token. GitHub's own OIDC token lasts about 5 minutes. A long `windsor up`, `bootstrap`, or `apply` against AKS can fail partway through once that token expires.

For `azure`, `cloud-auth` handles this. After `azure/use-kubelogin`, it runs [`scripts/refresh-federated-token.js`](scripts/refresh-federated-token.js), which does two things:

1. It writes a fresh token from GitHub's OIDC endpoint to `$AZURE_FEDERATED_TOKEN_FILE` (`$RUNNER_TEMP/azure-federated-token`), and exports that variable for the rest of the job. A failure here fails the step.
2. It starts a background process that rewrites the file every 2 minutes, until the job ends or 8 hours pass. If a refresh fails, the process keeps the old token and tries again.

`kubelogin` is not wrapped or changed. It reads a file that is always fresh. The script works the same on Linux, macOS, and Windows runners. The process writes a log to `$AZURE_FEDERATED_TOKEN_FILE.log`. The log never holds the token.

Calling `cloud-auth` again later in the job refreshes the file and does not start a second process.

Needs `permissions: id-token: write` on the job, for `ACTIONS_ID_TOKEN_REQUEST_TOKEN` and `_URL`. Also needs `node` on the runner. GitHub-hosted runners have it. Set `azure-refresh-federated-token: false` to skip this step.

This input does not change which login mode `kubelogin` uses. The kubeconfig's own mode applies. Set `azure-kubelogin-mode` on the `kubeconfig` action if you need a specific mode. It also does not set `AZURE_CLIENT_ID` or `AZURE_TENANT_ID`.

## Security

The action automatically detects and masks secrets in your workflow:

1. With `inject-secrets: true`, finds each environment variable whose value the CLI decrypted, by comparing the output of `windsor env` with and without `--decrypt`
2. Masks the value, and each line of a multi-line value, before it exports the variable to later steps
3. Only logs variable names, never their values
4. Maintains a minimal logging footprint to reduce potential information exposure
5. Reduces the threat surface by only using [actions/github-script](https://github.com/actions/github-script) with a pinned SHA

NOTE: When using third party actions, you should ALWAYS reference them explicitly by their SHA. Furthermore, it's expected that you have performed your own threat modeling on systems in which this mechanism is used. See [Security hardening for GitHub Actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions) for more information.

## Example Workflow

```yaml
name: CI

on:
  push:

jobs:
  windsorcli:
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
    runs-on: ${{ matrix.os }}
  
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Terraform
        uses: hashicorp/setup-terraform@v3
        with:
          terraform_version: 1.11.4
          terraform_wrapper: false

      - name: Install Windsor CLI
        uses: ./
        with:
          ref: v1.0.0
          context: local
          workdir: terraform/cluster/eks
```

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
