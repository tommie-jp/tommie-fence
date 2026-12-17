/**
 * ビルドしたときの git ハッシュ。`esbuild.mjs` が `__GIT_HASH__` に埋める (Docker では build-arg 経由)。
 * 埋めていない実行 (vitest・tsx など) では 'dev'。
 */
declare const __GIT_HASH__: string | undefined;

export const GIT_HASH: string = typeof __GIT_HASH__ === 'string' && __GIT_HASH__ !== '' ? __GIT_HASH__ : 'dev';
