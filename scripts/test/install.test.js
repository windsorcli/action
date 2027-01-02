#!/usr/bin/env node
// Runs the "Install Windsor CLI" step of action.yaml with stub curl, git, and go on PATH,
// and fails unless a good download is kept and a bad one is replaced by a source build.
// Run from the repo root on Linux or macOS, with the step extracted first:
//
//   python3 scripts/test/extract-step.py action.yaml 2 --wrap-js > install-step.js
//   node scripts/test/install.test.js install-step.js

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REF = 'v9.9.9';
const stepFile = path.resolve(process.argv[2]);

// writeScript writes an executable shell script. The file needs a shebang to run through execSync.
function writeScript(file, body) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

// runInstall runs the step in a child process, because the step can call process.exit.
// The release archive holds a windsor script with the given body. A null body makes curl fail.
function runInstall(releaseBody, stubs = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'install-'));
  const bin = path.join(root, 'bin');
  const toolCache = path.join(root, 'tool cache');
  const archive = path.join(root, 'release.tar.gz');

  if (releaseBody === null) {
    writeScript(path.join(bin, 'curl'), 'exit 22');
  } else {
    writeScript(path.join(root, 'release', 'windsor'), releaseBody);
    const tar = spawnSync('tar', ['-czf', archive, '-C', path.join(root, 'release'), 'windsor']);
    assert.strictEqual(tar.status, 0, 'could not build the release archive');
    writeScript(path.join(bin, 'curl'), `cp "${archive}" "$3"`);
  }
  for (const [tool, body] of Object.entries(stubs)) {
    writeScript(path.join(bin, tool), body);
  }
  // git clone only has to leave the folder that the build runs in.
  writeScript(path.join(bin, 'git'), 'for dir; do :; done\nmkdir -p "$dir/cmd/windsor"\n: > "$dir/go.mod"');
  // go build -o <path> writes a windsor that reports the requested version.
  writeScript(
    path.join(bin, 'go'),
    `[ "$1" = build ] || exit 0\nprintf '#!/bin/sh\\necho "Version: ${REF.slice(1)}"\\n' > "$3"\nchmod +x "$3"`
  );

  // The extracted script still holds the input expressions that the runner replaces.
  const step = path.join(root, 'step.js');
  const script = fs
    .readFileSync(stepFile, 'utf8')
    .replaceAll('${{ inputs.ref }}', REF)
    .replaceAll('${{ inputs.context }}', 'local')
    .replaceAll('${{ inputs.workdir }}', '');
  fs.writeFileSync(step, script);
  const runner = path.join(root, 'run.js');
  fs.writeFileSync(runner, `require(${JSON.stringify(step)})().catch((e) => { console.error(e); process.exit(1); });`);

  const result = spawnSync(process.execPath, [runner], {
    cwd: root,
    encoding: 'utf-8',
    env: {
      ...process.env,
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      RUNNER_TOOL_CACHE: toolCache,
      GITHUB_PATH: path.join(root, 'github-path'),
      GITHUB_ENV: path.join(root, 'github-env'),
      GITHUB_WORKSPACE: root,
    },
  });
  const installed = path.join(toolCache, 'windsor', REF, 'windsor');
  const version = spawnSync(installed, ['version'], { encoding: 'utf-8' });
  return { status: result.status, output: result.stdout + result.stderr, installed: `${version.stdout}${version.stderr}`.trim() };
}

// The release stubs print to stderr, as the real CLI does.
const cases = [
  { name: 'right version', body: `echo "Version: ${REF.slice(1)}" >&2`, log: 'Successfully installed Windsor CLI version' },
  { name: 'cleanup fails', body: `echo "Version: ${REF.slice(1)}" >&2`, stubs: { rm: 'exit 1' }, log: 'Successfully installed Windsor CLI version' },
  { name: 'extraction leaves no binary', body: 'exit 0', stubs: { tar: 'exit 0' }, log: 'Release download failed' },
  { name: 'wrong version', body: 'echo "Version: 0.0.1" >&2', log: `Version mismatch: expected ${REF}, got 0.0.1` },
  { name: 'version command fails', body: 'exit 1', log: 'The downloaded CLI failed the version check' },
  { name: 'download fails', body: null, log: 'Release download failed' },
];

for (const { name, body, stubs, log } of cases) {
  const { status, output, installed } = runInstall(body, stubs);
  assert.strictEqual(status, 0, `${name}: the step failed\n${output}`);
  assert(output.includes(log), `${name}: the log lacks "${log}"\n${output}`);
  assert.strictEqual(installed, `Version: ${REF.slice(1)}`, `${name}: the installed CLI is not the source build\n${output}`);
  if (log.startsWith('Successfully')) {
    assert(!output.includes('building from source'), `${name}: the download was not kept\n${output}`);
  }
  if (log !== 'Release download failed') {
    assert(!output.includes('Release download failed'), `${name}: reported as a failed download\n${output}`);
  }
  console.log(`ok - ${name}`);
}
