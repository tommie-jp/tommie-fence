#!/usr/bin/env node
// デスクトップ拡張 (.mcpb) に詰める中身を、1 つのフォルダに揃える。
//
//   npm run build --workspace fence-mcp -- --production
//   npm run mcpb --workspace fence-mcp
//   npx @anthropic-ai/mcpb pack .build/mcpb/tommie-fence tommie-fence-<版>.mcpb   (最後に言う 1 行をそのまま回す)
//
// .mcpb は「manifest.json と、サーバーと、その依存を全部」入れた zip。Claude Desktop がそれを開いて、
// 中の `server/server.cjs` (手元版 = stdio) を自分の Node で起こす。だから**依存を束の中に全部持つ**。
//
// 束 (esbuild) に入らない依存は sharp の 1 つ (`esbuild.mjs` の NATIVE)。sharp は **OS と CPU ごとに別の実装**
// (`@img/sharp-darwin-arm64` など) で、npm は入れた機械の分しか入れない。
//
// そこで sharp の実装は `--targets` で選ぶ。入っていない OS の分は、**package-lock.json に書かれた版を、
// 書かれた場所から取り、書かれたハッシュ (integrity) と突き合わせてから**入れる (`npm ci` と同じ確かめ方)。
// それ以外の依存は、`npm ci` で入った node_modules から、辿れる物を全部そのまま写す。
//
//   --targets darwin-arm64,darwin-x64,win32-x64   既定。Claude Desktop が動く OS
//   --targets host                                この機械に入っている分だけ (取りに行かない。試験が使う)
//   --out <フォルダ>                              揃える先。既定はリポジトリ直下の .build/mcpb/tommie-fence
//
// zip にする所 (`mcpb pack`) はここでは回さない。道具を依存に足さずに済むように、最後にその 1 行を言う。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..');
const root = join(pkgDir, '..', '..');

/** 束に入らない依存 (`esbuild.mjs` の NATIVE と同じ)。 */
const NATIVE = ['sharp'];
/** サーバーの隣に置く物 (`dist/` から)。公開版の入口 (http.cjs・tool-worker.cjs) と .map は入れない。 */
const SERVER_FILES = ['server.cjs', 'library.json', 'figure-view.html', 'sim-worker.mjs'];
const DEFAULT_TARGETS = ['darwin-arm64', 'darwin-x64', 'win32-x64'];
/** sharp の OS ごとの実装の名前 (`@img/sharp-<OS>-<CPU>` と、あれば `@img/sharp-libvips-<OS>-<CPU>`)。 */
const PLATFORM_PACKAGE = /^@img\/sharp-(?:libvips-)?([a-z0-9]+-[a-z0-9]+)$/;

class PackError extends Error {}

function fail(message) {
  throw new PackError(message);
}

function parseArgs(argv) {
  const options = { targets: DEFAULT_TARGETS, out: join(root, '.build', 'mcpb', 'tommie-fence') };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === '--targets' || arg === '--out') {
      if (value === undefined || value.startsWith('--')) fail(`${arg} の後ろに値を書きます`);
      if (arg === '--targets') options.targets = value.split(',').map((t) => t.trim()).filter((t) => t !== '');
      else options.out = resolve(value);
      i += 1;
    } else {
      fail(`知らない引数です: ${arg} (書けるのは --targets と --out)`);
    }
  }
  if (options.targets.length === 0) fail('--targets が空です');
  return options;
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

/** `name` を、`from` から上へ node_modules を探して見つける (Node が探す順と同じ)。 */
function findPackage(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    if (dirname(dir) === dir) return undefined;
  }
}

/**
 * 依存を辿れるだけ辿る。返すのは「node_modules から見た置き場所 → 実際のフォルダ」。
 * 任意の依存 (optionalDependencies) は、入っていなければ飛ばす (別の OS の実装がそれ)。
 */
function closureOf(names, from) {
  const found = new Map();
  const walk = (name, origin, optional) => {
    const dir = findPackage(name, origin);
    if (dir === undefined) {
      if (optional) return;
      fail(`依存 ${name} が node_modules にありません。先に npm ci を回します`);
    }
    const marker = `${sep}node_modules${sep}`;
    const at = dir.indexOf(marker);
    // キーは `/` で区切る (`@img/sharp-win32-x64`)。Windows の `\` のままだと、OS ごとの実装と見分けられない。
    const key = dir.slice(at + marker.length).split(sep).join('/');
    if (found.has(key)) return;
    found.set(key, dir);
    const manifest = readJson(join(dir, 'package.json'));
    for (const dep of Object.keys(manifest.dependencies ?? {})) walk(dep, dir, false);
    for (const dep of Object.keys(manifest.optionalDependencies ?? {})) walk(dep, dir, true);
  };
  for (const name of names) walk(name, from, false);
  return found;
}

/** パッケージ 1 つを写す。中に入れ子の node_modules があっても、それは別に (辿った分だけ) 写すので除く。 */
function copyPackage(from, to) {
  cpSync(from, to, {
    recursive: true,
    dereference: true,
    filter: (source) => !relative(from, source).split(sep).includes('node_modules'),
  });
}

/** package-lock.json から、ある OS の sharp の実装 (1 つか 2 つ) を引く。 */
function lockedPlatformPackages(lock, target) {
  const wanted = [`@img/sharp-${target}`, `@img/sharp-libvips-${target}`];
  const entries = [];
  for (const name of wanted) {
    const entry = lock.packages?.[`node_modules/${name}`];
    if (entry !== undefined) entries.push({ name, ...entry });
  }
  if (!entries.some((e) => e.name === `@img/sharp-${target}`)) {
    fail(`package-lock.json に @img/sharp-${target} がありません (--targets の綴りを確かめます。例: darwin-arm64)`);
  }
  return entries;
}

/**
 * 入っていない OS の実装を取ってくる。取るのは npm (`npm pack`。代理サーバーとキャッシュの設定をそのまま使う)、
 * 確かめるのはここ: **package-lock.json の integrity と同じでなければ入れない。**
 */
function fetchLocked(entry, to, scratch) {
  if (typeof entry.integrity !== 'string' || !entry.integrity.startsWith('sha512-')) {
    fail(`${entry.name}: package-lock.json に sha512 の integrity がありません`);
  }
  const before = new Set(readdirSync(scratch));
  execFileSync('npm', ['pack', `${entry.name}@${entry.version}`, '--pack-destination', scratch, '--silent'], {
    cwd: scratch,
    stdio: ['ignore', 'ignore', 'inherit'],
    shell: process.platform === 'win32',
  });
  const tarball = readdirSync(scratch).find((file) => !before.has(file) && file.endsWith('.tgz'));
  if (tarball === undefined) fail(`${entry.name}@${entry.version} を取れませんでした`);
  const file = join(scratch, tarball);
  const digest = `sha512-${createHash('sha512').update(readFileSync(file)).digest('base64')}`;
  if (digest !== entry.integrity) {
    fail(`${entry.name}@${entry.version}: 取った物のハッシュが package-lock.json と違います。入れません`);
  }
  mkdirSync(to, { recursive: true });
  // npm の tarball は中身が `package/` の下にある。
  execFileSync('tar', ['-xzf', file, '-C', to, '--strip-components=1'], { stdio: ['ignore', 'ignore', 'inherit'] });
}

function sizeOf(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? sizeOf(path) : statSync(path).size;
  }
  return total;
}

function main() {
  const { targets, out } = parseArgs(process.argv.slice(2));
  const hostOnly = targets.length === 1 && targets[0] === 'host';
  if (!hostOnly && targets.includes('host')) fail('--targets の host は、単独で書きます');

  // 取りに行く物は、何かを消したり写したりする前に決める (綴りの誤りで、揃えかけのフォルダを残さない)。
  const lock = hostOnly ? undefined : readJson(join(root, 'package-lock.json'));
  const wanted = lock === undefined ? [] : targets.flatMap((target) => lockedPlatformPackages(lock, target));

  const dist = join(pkgDir, 'dist');
  for (const file of SERVER_FILES) {
    if (!existsSync(join(dist, file))) {
      fail(`dist/${file} がありません。先に npm run build --workspace fence-mcp -- --production を回します`);
    }
  }

  // 置き場所を間違えて大事なフォルダを消さないように、消すのは「空か、前にここが作った物」だけ。
  if (existsSync(out) && readdirSync(out).length > 0 && !existsSync(join(out, 'manifest.json'))) {
    fail(`${out} は空でなく、前に揃えた物でもありません。消さずに止めます`);
  }
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'server'), { recursive: true });

  for (const file of SERVER_FILES) cpSync(join(dist, file), join(out, 'server', file));
  // フォントの設定 (manifest.json の FONTCONFIG_FILE が指す)。
  cpSync(join(pkgDir, 'mcpb', 'fonts.conf'), join(out, 'server', 'fonts.conf'));
  cpSync(join(pkgDir, 'LICENSE'), join(out, 'LICENSE'));
  // 束の中の ngspice と eecircuit-engine のライセンス (BSD は、バイナリで配るときも載せるのが条件)。
  cpSync(join(pkgDir, '..', 'fence-sim', 'THIRD_PARTY.md'), join(out, 'THIRD_PARTY.md'));
  // 絵は VS Code の拡張と同じ 1 枚を使う (2 か所に持たない)。
  cpSync(join(pkgDir, '..', 'tommie-fence', 'icon.png'), join(out, 'icon.png'));

  // 依存。OS ごとの実装は後で選ぶので、ここでは除いておく。
  const closure = closureOf(NATIVE, pkgDir);
  const hostTargets = new Set();
  let copied = 0;
  for (const [key, dir] of closure) {
    const platform = PLATFORM_PACKAGE.exec(key)?.[1];
    if (platform !== undefined) {
      hostTargets.add(platform);
      if (!hostOnly && !targets.includes(platform)) continue;
    }
    copyPackage(dir, join(out, 'node_modules', key));
    copied += 1;
  }

  const chosen = hostOnly ? [...hostTargets] : targets;
  if (chosen.length === 0) fail('この機械に sharp の実装が入っていません。先に npm ci を回します');
  const missing = wanted.filter((entry) => !existsSync(join(out, 'node_modules', entry.name))); // 入っていた分は、もう写してある
  if (missing.length > 0) {
    const scratch = mkdtempSync(join(tmpdir(), 'fence-mcpb-'));
    try {
      for (const entry of missing) {
        fetchLocked(entry, join(out, 'node_modules', entry.name), scratch);
        copied += 1;
        console.log(`  取った: ${entry.name}@${entry.version} (package-lock.json のハッシュと一致)`);
      }
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }

  // 版と、動く OS は、ここで入れる (版を 2 か所で上げずに済むように、元は package.json の 1 か所)。
  const manifest = readJson(join(pkgDir, 'mcpb', 'manifest.json'));
  const platforms = [...new Set(chosen.map((target) => target.split('-')[0].replace(/musl$/, '')))].sort();
  const staged = {
    ...manifest,
    version: readJson(join(pkgDir, 'package.json')).version,
    compatibility: { ...manifest.compatibility, platforms },
  };
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(staged, null, 2)}\n`);

  const megabytes = (sizeOf(out) / 1024 / 1024).toFixed(1);
  // 今いる所の下なら短く、外なら丸ごと言う。
  const near = relative(process.cwd(), out);
  const shown = near === '' ? '.' : near.startsWith('..') ? out : near;
  console.log(`  ${shown}  依存 ${copied} 個、${megabytes} MB、動く OS: ${platforms.join(' ')}`);
  console.log(`  .mcpb にする: npx @anthropic-ai/mcpb pack ${shown} tommie-fence-${staged.version}.mcpb`);
}

try {
  main();
} catch (error) {
  if (!(error instanceof PackError)) throw error;
  console.error(`mcpb: ${error.message}`);
  process.exit(2);
}
