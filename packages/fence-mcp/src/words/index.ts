import { EN } from './en.ts';
import { JA } from './ja.ts';
import type { ServerLang, Words } from './types.ts';

export type { ServerLang, Words } from './types.ts';

export const SERVER_LANGS: readonly ServerLang[] = ['ja', 'en'];

export const isServerLang = (value: unknown): value is ServerLang => value === 'ja' || value === 'en';

export const wordsOf = (lang: ServerLang): Words => (lang === 'en' ? EN : JA);
