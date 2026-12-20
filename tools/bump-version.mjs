import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = path.join(root, 'package.json');
const lockPath = path.join(root, 'package-lock.json');
const corePath = path.join(root, 'www', 'js', 'core.js');
const policyPath = path.join(root, 'release-policy.json');
const swPath = path.join(root, 'www', 'sw.js');

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const KINDS = ['major', 'minor', 'patch'];
const APP_RE = /const APP_VERSION = '[^']*';/;
const CACHE_RE = /const CACHE = 'vidaplus-[^']*';/;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const target = args.find((arg) => !arg.startsWith('--'));

if (!target || args.includes('--help') || args.includes('-h')) {
  console.log('Uso: node tools/bump-version.mjs <major|minor|patch|X.Y.Z> [--dry-run]');
  console.log('Ex.: node tools/bump-version.mjs minor   -> 1.1.1 vira 1.2.0');
  console.log('     node tools/bump-version.mjs 1.2.0');
  process.exit(target ? 0 : 1);
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const current = pkg.version;
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-rc\.[1-9]\d*)?$/.test(current)) {
  console.error(`Versão atual inválida em package.json: "${current}"`);
  process.exit(1);
}

function nextVersion(from, wanted) {
  if (KINDS.includes(wanted)) {
    const [major, minor, patch] = from.split('-')[0].split('.').map(Number);
    if (wanted === 'major') return `${major + 1}.0.0`;
    if (wanted === 'minor') return `${major}.${minor + 1}.0`;
    return `${major}.${minor}.${patch + 1}`;
  }
  if (!SEMVER.test(wanted)) {
    console.error(`Versão inválida: "${wanted}". Use major, minor, patch ou X.Y.Z.`);
    process.exit(1);
  }
  return wanted;
}

const next = nextVersion(current, target);
if (next === current) {
  console.log(`Versão já é ${current}; sincronizando package-lock.json.`);
}

const coreText = fs.readFileSync(corePath, 'utf8');
if (!APP_RE.test(coreText)) {
  console.error('APP_VERSION não encontrada em www/js/core.js');
  process.exit(1);
}

const swText = fs.readFileSync(swPath, 'utf8');
if (!CACHE_RE.test(swText)) {
  console.error("CACHE 'vidaplus-...' não encontrado em www/sw.js");
  process.exit(1);
}

const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
pkg.version = next;
lock.version = next;
if (lock.packages && lock.packages['']) lock.packages[''].version = next;

const outputs = [
  [pkgPath, JSON.stringify(pkg, null, 2) + '\n'],
  [lockPath, JSON.stringify(lock, null, 2) + '\n'],
  [corePath, coreText.replace(APP_RE, `const APP_VERSION = '${next}';`)],
  [swPath, swText.replace(CACHE_RE, `const CACHE = 'vidaplus-${next}';`)],
];

// A version bump must not inherit a previous release approval.
if (next !== current) {
  const policy = JSON.parse(fs.readFileSync(policyPath, 'utf8'));
  if (policy.version !== current || policy.activeSchema !== 4 || policy.activationEnabled !== false) {
    throw new Error('Política de publicação incompatível; revisão explícita necessária.');
  }
  delete policy.physicalExceptionAccepted;
  delete policy.physicalExceptionVersion;
  Object.assign(policy, { version: next, status: 'prepared', distributionAuthorized: false,
    physicalChecksConfirmed: false, approvalReference: null });
  outputs.push([policyPath, JSON.stringify(policy, null, 2) + '\n']);
}

for (const [file, content] of outputs) {
  const label = path.relative(root, file);
  if (dryRun) {
    console.log(`[dry-run] ${label}`);
  } else {
    fs.writeFileSync(file, content);
    console.log(`ok ${label}`);
  }
}

console.log(dryRun ? `Planejado: ${current} -> ${next}` : `Versão: ${current} -> ${next}`);
console.log('Agora rode: npm test');
