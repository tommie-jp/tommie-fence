import { describe, expect, it } from 'vitest';
import { finishCircuit } from './circuit.ts';
import { CORE_VERSIONS, runFigure } from './cores.ts';
import { KINDS, packageOf } from './kinds.ts';
import type { Kind } from './kinds.ts';
import { stampMcp } from './stamp.ts';
import { VERSION } from './version.ts';

const drawn = (kind: Kind, source: string): string => {
  const ran = runFigure(kind, source, { label: 'x', offset: 0 });
  return ran.circuit === null ? ran.svg : finishCircuit(ran.circuit, ran.circuit.compiled.svg ?? '');
};
const viewBoxOf = (svg: string): number[] => (/viewBox="([^"]+)"/.exec(svg)?.[1] ?? '').split(' ').map(Number);

const SOURCES: Readonly<Record<Kind, string>> = {
  circuit: 'parts:\n  R1: resistor 1,1 3,1 330\n',
  breadboard: 'board: half\nparts:\n  R1: resistor a5 a9 330\n',
  perfboard: 'board:\n  size: 6x6\nparts:\n  R1: resistor b3 e3 330\n',
  copper: 'board:\n  size: 20x10mm\n',
  vna: '{}', scope: 'ch1: sine 1kHz 1V\n', spectrum: '{}', graph: 'x: 0..1\n', logic: '{}',
};

describe('図の右下の刻印', () => {
  it.each(KINDS)('%s: フェンスの版の後ろに、MCP の版と AI の名前を並べる', (kind) => {
    const svg = stampMcp(drawn(kind, SOURCES[kind]), kind, 'Claude Code');
    const said = [...svg.matchAll(/>([^<>]*)<\/text>/g)].map(([, text]) => text).join(' · ');
    expect(said.endsWith(`${packageOf(kind)} ${CORE_VERSIONS[kind]} · fence-mcp ${VERSION} · Claude Code`)).toBe(true);
  });

  it('AI の名前が分からなければ、MCP の版だけを足す', () => {
    expect(stampMcp(drawn('scope', SOURCES.scope), 'scope', null)).toContain(` · fence-mcp ${VERSION}</text>`);
  });

  it('`stamp: off` の図には何も足さない', () => {
    const svg = drawn('circuit', `style:\n  stamp: off\n${SOURCES.circuit}`);
    expect(stampMcp(svg, 'circuit', 'Claude')).toBe(svg);
  });

  it('字が収まる図は大きさを変えない', () => {
    const before = drawn('breadboard', SOURCES.breadboard);
    expect(viewBoxOf(stampMcp(before, 'breadboard', 'Claude'))).toEqual(viewBoxOf(before));
  });

  it('小さい図は下の行へ折り返す。幅・位置・縮尺は変えず、図を片側に寄せない', () => {
    const before = drawn('circuit', SOURCES.circuit);
    const after = stampMcp(before, 'circuit', 'Claude Code');
    const rows = [...after.matchAll(/ y="([\d.]+)"[^>]*>((?:circuit-fence|fence-mcp|Claude)[^<]*)<\/text>/g)].map(([, y, said]) => ({ y: Number(y), said }));
    expect(rows.map(({ said }) => said)).toEqual([`circuit-fence ${CORE_VERSIONS.circuit}`, `fence-mcp ${VERSION}`, 'Claude Code']);
    expect(rows[1]?.y).toBeGreaterThan(rows[0]?.y ?? 0);
    const [x0, y0, w0, h0 = 0] = viewBoxOf(before);
    const [x1, y1, w1, h1 = 0] = viewBoxOf(after);
    expect([x1, y1, w1]).toEqual([x0, y0, w0]);
    expect(h1).toBeGreaterThan(h0);
    const height = (svg: string): number => Number(/<svg[^>]*\sheight="([\d.]+)"/.exec(svg)?.[1]);
    expect(height(after) / h1).toBeCloseTo(height(before) / h0, 2);
  });

  it('1 語でも収まらない長い名乗りは、字を縮める', () => {
    const svg = stampMcp(drawn('circuit', SOURCES.circuit), 'circuit', 'x'.repeat(32));
    expect(Number(/font-size="([\d.]+)"[^>]*>x{32}</.exec(svg)?.[1])).toBeLessThan(12);
  });

  it('地を塗る配色の小さい図は、伸ばした所まで地を塗る', () => {
    const before = drawn('perfboard', `style:\n  theme: dark\n${SOURCES.perfboard}`);
    const svg = stampMcp(before, 'perfboard', 'Claude Code');
    const [x, y, width, height = 0] = viewBoxOf(svg);
    expect(height).toBeGreaterThan(viewBoxOf(before)[3] ?? 0);
    expect(svg).toContain(`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#1b211d"/>`);
  });

  it('何枚かを並べた図は、枚の枠に収まるように字を縮める', () => {
    const sheet = (name: string): string => `  - name: ${name}\n    board:\n      size: 6x6\n    parts:\n      R1: resistor b3 e3 330\n`;
    const before = drawn('perfboard', `sheets:\n${sheet('one')}${sheet('two')}`);
    const after = stampMcp(before, 'perfboard', 'Claude Code');
    expect(after).toContain('· Claude Code</text>');
    expect(viewBoxOf(after)).toEqual(viewBoxOf(before));
    const size = (svg: string): number => Number(/font-size="([\d.]+)"[^>]*>perfboard-fence /.exec(svg)?.[1]);
    expect(size(after)).toBeLessThan(size(before));
  });
});
