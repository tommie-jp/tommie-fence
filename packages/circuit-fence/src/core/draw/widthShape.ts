import { DEFAULT_WIRE_WIDTH } from '../tex/generate.ts';

/**
 * 線の太さで形の変わる記号 (`widthBound`) を、その太さの形にする。生成台は点が太さに比例して動く記号にだけ、線の太さ 1.6 pt の
 * 形のうち 0.8 pt の形と違う欄 (`thick`) を控えてある (0.4 pt と 2.4 pt の形が按分で当たると確かめた物)。その欄の数を太さで按分する。
 */
const THICK_WIRE = 1.6;

export function atWidth<T extends object>(base: T, thick: Partial<T>, wire: number): T {
  const t = (wire - DEFAULT_WIRE_WIDTH) / (THICK_WIRE - DEFAULT_WIRE_WIDTH);
  const entries = Object.entries(thick).map(([key, value]) => [key, lerp((base as Record<string, unknown>)[key], value, t)]);
  return { ...base, ...Object.fromEntries(entries) };
}

/** 同じ組み立ての 2 つの値を、数だけ按分する。生成台が組み立ての同じ物だけを控えるので、数でない所は a のまま。 */
function lerp(a: unknown, b: unknown, t: number): unknown {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (Array.isArray(a) && Array.isArray(b)) return a.map((one: unknown, index) => lerp(one, b[index], t));
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    return Object.fromEntries(Object.entries(a).map(([key, value]) => [key, lerp(value, (b as Record<string, unknown>)[key], t)]));
  }
  return a;
}
