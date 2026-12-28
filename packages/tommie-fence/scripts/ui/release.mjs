import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LATEST = 'https://api.github.com/repos/tommie-jp/tommie-fence/releases/latest';

const get = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} が ${response.status} を返しました`);
  return response;
};

/** 公開中の最新の Release の `.vsix` を `folder` に落とし、`SHA256SUMS` と突き合わせる。 */
export async function fetchRelease(folder) {
  const { assets } = await (await get(LATEST)).json();
  const vsix = assets.find((one) => /^tommie-fence-[\d.]+\.vsix$/.test(one.name));
  const sums = assets.find((one) => one.name === 'SHA256SUMS');
  if (vsix === undefined || sums === undefined) throw new Error('最新の Release に .vsix か SHA256SUMS がありません');
  const [bytes, list] = await Promise.all([
    get(vsix.browser_download_url).then((one) => one.arrayBuffer()),
    get(sums.browser_download_url).then((one) => one.text()),
  ]);
  const data = Buffer.from(bytes);
  const sum = createHash('sha256').update(data).digest('hex');
  if (!list.split('\n').some((line) => line.startsWith(sum) && line.endsWith(vsix.name))) throw new Error(`${vsix.name} の SHA-256 が合いません`);
  const path = join(folder, vsix.name);
  writeFileSync(path, data);
  return path;
}
