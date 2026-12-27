import { describe, expect, test } from 'vitest';
import { askedLang, langOf, searchWithLang, withLang } from './lang.ts';

describe('askedLang', () => {
  test('?lang= の ja と en を読む (大文字・地域つきも)', () => {
    expect(askedLang('?lang=ja')).toBe('ja');
    expect(askedLang('?doc=x.md&lang=en')).toBe('en');
    expect(askedLang('?lang=EN-us')).toBe('en');
  });

  test('無い・空・知らない言語は null', () => {
    expect(askedLang('')).toBeNull();
    expect(askedLang('?lang=')).toBeNull();
    expect(askedLang('?lang=fr')).toBeNull();
    expect(askedLang('?lang=japan')).toBeNull();
  });
});

describe('langOf', () => {
  test('URL の指定が、ブラウザの言語に勝つ', () => {
    expect(langOf('?lang=en', 'ja')).toBe('en');
    expect(langOf('?lang=ja', 'en-US')).toBe('ja');
  });

  test('指定が無いか読めなければ、ブラウザの言語', () => {
    expect(langOf('', 'ja-JP')).toBe('ja');
    expect(langOf('?lang=fr', 'ja')).toBe('ja');
    expect(langOf('', 'fr')).toBe('en');
  });
});

describe('withLang', () => {
  test('指定をリンクに残す。無ければそのまま', () => {
    expect(withLang('https://a.test/', '?lang=en')).toBe('https://a.test/?lang=en');
    expect(withLang('https://a.test/?doc=x.md', '?lang=ja')).toBe('https://a.test/?doc=x.md&lang=ja');
    expect(withLang('https://a.test/', '')).toBe('https://a.test/');
    expect(withLang('https://a.test/', '?lang=fr')).toBe('https://a.test/');
  });
});

describe('searchWithLang', () => {
  test('lang だけを足す・替える。ほかの綴りは変えない', () => {
    expect(searchWithLang('', 'en')).toBe('?lang=en');
    expect(searchWithLang('?doc=examples/a/01.md&lang=ja&dev', 'en')).toBe('?doc=examples/a/01.md&dev&lang=en');
  });
});
