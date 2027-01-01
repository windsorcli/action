#!/usr/bin/env node
// Runs the "Set Windsor CLI environment variables" step of action.yaml against the
// test/secrets project, and fails unless every decrypted value is masked before the
// step writes it to GITHUB_ENV. Run from the repo root, with the real windsor CLI and
// scripts/test/fake-sops on PATH:
//
//   node scripts/test/mask-secrets.test.js <cli-ref>
//
// RUNNER_TOOL_CACHE/windsor/<cli-ref> MUST be the folder that holds the windsor CLI.

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const STEP_NAME = 'Set Windsor CLI environment variables';

const SECRETS = {
  MASK_LEGACY: 'fake-token-4f1c',
  MASK_HELPER: 'fake-helper-82ab',
  MASK_COMPOSITE: 'user:fake-token-4f1c@host',
  MASK_QUOTED: "it's a 'fake' 100%0A value",
  MASK_MULTILINE: 'fake-first=9d3e\nfake second line\nEOF\nfake-last-77c0',
};
const PUBLIC = { MASK_PUBLIC: 'public value' };

// Returns the `script: |` block of the named step. It reads the text instead of parsing
// the YAML, because Node has no YAML parser and the check runs on every runner OS.
function extractScript(file, stepName) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const step = lines.findIndex((line) => line.trim() === `- name: ${stepName}`);
  assert(step !== -1, `${file} has no step named "${stepName}"`);
  const start = lines.findIndex((line, i) => i > step && line.trim() === 'script: |');
  assert(start !== -1, `step "${stepName}" has no script block`);
  const indent = lines[start].search(/\S/);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.trim() && line.search(/\S/) <= indent);
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
}

// Parses a GITHUB_ENV file as the runner does: NAME<<DELIMITER, the value, DELIMITER.
function parseEnvFile(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const vars = {};
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]) continue;
    const header = lines[i].match(/^([^=]+?)<<(.+)$/);
    assert(header, `GITHUB_ENV line ${i + 1} is not a NAME<<DELIMITER header`);
    const end = lines.indexOf(header[2], i + 1);
    assert(end !== -1, `GITHUB_ENV has no closing delimiter for ${header[1]}`);
    vars[header[1]] = lines.slice(i + 1, end).join('\n');
    i = end;
  }
  return vars;
}

async function main() {
  const ref = process.argv[2];
  assert(ref, 'usage: node scripts/test/mask-secrets.test.js <cli-ref>');

  const inputs = { ref, context: 'test', workdir: 'test/secrets', 'inject-secrets': 'true' };
  const script = extractScript('action.yaml', STEP_NAME).replace(
    /\$\{\{\s*inputs\.([\w-]+)\s*\}\}/g,
    (_, name) => inputs[name] ?? '',
  );

  const envFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mask-secrets-')), 'env');
  fs.writeFileSync(envFile, '');
  process.env.GITHUB_ENV = envFile;

  const masks = new Set();
  let masksAtFirstWrite = null;

  // Collects workflow commands instead of printing them, so that this check does not
  // register masks with the runner that executes it.
  const log = console.log;
  console.log = (...args) => {
    const command = String(args[0]).match(/^::add-mask::([\s\S]*)$/);
    if (command) {
      masks.add(command[1].replace(/%0D/g, '\r').replace(/%0A/g, '\n').replace(/%25/g, '%'));
    } else {
      log(...args);
    }
  };
  const core = { setSecret: (value) => masks.add(value) };

  const append = fs.appendFileSync;
  fs.appendFileSync = (file, ...args) => {
    if (file === envFile && !masksAtFirstWrite) masksAtFirstWrite = new Set(masks);
    return append(file, ...args);
  };

  const AsyncFunction = (async () => {}).constructor;
  await new AsyncFunction('require', 'core', script)(require, core);
  console.log = log;

  const injected = parseEnvFile(envFile);
  const failures = [];
  const check = (ok, message) => ok || failures.push(message);

  for (const [name, value] of Object.entries({ ...SECRETS, ...PUBLIC })) {
    check(injected[name] === value, `${name} is not injected with its exact value`);
  }
  for (const [name, value] of Object.entries(SECRETS)) {
    const parts = [value, ...value.split('\n')];
    check(parts.every((part) => masks.has(part)), `${name} is not masked`);
    check(parts.every((part) => masksAtFirstWrite?.has(part)), `${name} is not masked before the write to GITHUB_ENV`);
  }
  for (const [name, value] of Object.entries(PUBLIC)) {
    check(!masks.has(value), `${name} is masked, but it is not a secret`);
  }
  check(!masks.has(''), 'an empty value is masked');

  if (failures.length > 0) {
    failures.forEach((message) => console.error(`::error::${message}`));
    process.exit(1);
  }
  console.log(`All ${Object.keys(SECRETS).length} decrypted values are masked before the write to GITHUB_ENV`);
}

main().catch((error) => {
  console.error(`::error::${error.message}`);
  process.exit(1);
});
