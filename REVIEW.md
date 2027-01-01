# Review rules

This repository is a public GitHub Action. Workflows in other repositories run `action.yaml` and the sub-actions, and many pin an older version.

Report as important:

- A removed or renamed input or output, a new required input, or a changed default. The PR needs the `breaking` label. A newer pinned tool version is not a changed default, unless it breaks callers.
- A change that works only with a newer Windsor CLI. Callers can pin an older release with `ref`.
- A `${{ }}` expression that puts an input, an output, or event text into a `run:` or `github-script` script. Pass it through `env:`.
- A secret or token that can reach a log, an output, or a file that stays on the runner, including a change that weakens masking.
- A command or path that fails on one of Linux, macOS, or Windows runners.
- A step that hides a failure, so that the job passes.
- An action or downloaded tool without a pinned SHA or version.

Report as a nit: a README input table or example that no longer matches the `action.yaml` of that action.

The shared workflow that `claude-code-review.yaml` calls sets the job conditions, concurrency, and credential scan, and lowers the permissions of each job. Do not report one as missing from the caller. A caller that grants less than the shared jobs request is a fault.

Do not report the style of YAML, shell, or JavaScript.
