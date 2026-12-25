import { describe, expect, it } from 'vitest';
import { fold, haystackOf, hitsAll, soughtOf } from './words.ts';

const found = (query: string, text: string): boolean => hitsAll(haystackOf(text), soughtOf(query));

describe('探す言葉', () => {
  it('全角と半角、大文字と小文字、長音の有無を揃える', () => {
    expect(fold('ＮＥ５５５ タイマー')).toBe('ne555 タイマ');
    expect(found('センサー', '温度センサ')).toBe(true);
  });

  it('英語の言葉が、日本語で書いた所に当たる (逆も)', () => {
    expect(found('op-amp', 'オペアンプ ×2')).toBe(true);
    expect(found('n-channel MOSFET', 'N チャネル MOSFET 60 V')).toBe(true);
    expect(found('抵抗', 'R1: resistor 1,1 3,1')).toBe(true);
  });

  it('2 語以上は、離れた所にあっても全部に当たれば当たり', () => {
    expect(found('LED switch', '押すと点く\nスイッチで LED を点ける')).toBe(true);
    expect(found('LED switch', 'LED を点ける')).toBe(false);
  });

  it('続けて書いた日本語は、表にある言葉で切る', () => {
    expect(found('赤色LEDの点滅', '点滅する回路\nD1: led 3,1 3,3 red')).toBe(true);
  });

  it('英字は語の境目で比べる', () => {
    expect(found('LED', 'voltage controlled')).toBe(false);
    expect(found('LED', 'two LEDs')).toBe(true);
  });

  it('知らない言葉は、書いたままの字で探す', () => {
    expect(found('こんな部品は無い', '無線の部品')).toBe(false);
    expect(found('SPI', 'spi のバス')).toBe(true);
  });
});
