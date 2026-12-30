/**
 * ビルドしたときの git ハッシュ。`esbuild.mjs` が `__GIT_HASH__` に埋める (Docker では build-arg 経由)。
 * 埋めていない実行 (vitest・tsx など) では 'dev'。
 */
declare const __GIT_HASH__: string | undefined;

export const GIT_HASH: string = typeof __GIT_HASH__ === 'string' && __GIT_HASH__ !== '' ? __GIT_HASH__ : 'dev';

/** そのコミットの日時 (ISO 8601)。`esbuild.mjs` が `__GIT_DATE__` に埋める (Docker では build-arg 経由)。無ければ空。 */
declare const __GIT_DATE__: string | undefined;

const GIT_DATE: string = typeof __GIT_DATE__ === 'string' ? __GIT_DATE__ : '';

const JST_MS = 9 * 60 * 60 * 1000;

/** `2026-12-29T21:35:01Z` → `2026-12-30 06:35 JST`。**サーバーの時間帯に依らない**。読めない字は null。 */
export function jstOf(iso: string): string | null {
  // 時間帯の無い日時は、機械の時間帯で読まれてずれるので受けない。
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(iso)) return null;
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : `${new Date(at + JST_MS).toISOString().slice(0, 16).replace('T', ' ')} JST`;
}

/** 版の番号の後ろに添える字 (`2026-12-30 06:35 JST、git 37b4198d4`)。日時が無ければハッシュだけ。 */
export function buildLabel(hash: string = GIT_HASH, date: string = GIT_DATE): string {
  const at = jstOf(date);
  return at === null ? `git ${hash}` : `${at}、git ${hash}`;
}
