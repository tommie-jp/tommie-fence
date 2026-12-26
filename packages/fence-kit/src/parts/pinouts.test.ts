import { describe, expect, test } from 'vitest';
import { lookupGateUnits, lookupPinout, lookupRole, pinoutModels, pinoutTable } from './pinouts.ts';

/**
 * DIP のピンの名前の表 (52 の docs/95 の段 1)。**型番で引いて、3 つのフェンスが
 * 同じ名前を刷る**。名前は TI のデータシートの端子図の印字 (段 0 で確かめた)。
 */

describe('ピンの名前の表', () => {
  test('names the eight pins of the NE555 as printed on the TI data sheet', () => {
    expect(lookupPinout('NE555', 8)).toEqual({
      model: 'NE555',
      names: ['GND', 'TRIG', 'OUT', 'RESET', 'CONT', 'THRES', 'DISCH', 'VCC'],
    });
  });

  test('keeps the TLC555 apart from the NE555 because its supply pin reads VDD', () => {
    expect(lookupPinout('TLC555', 8)?.names[7]).toBe('VDD');
    expect(lookupPinout('NE555', 8)?.names[7]).toBe('VCC');
  });

  test('keeps the TL071 and the TL072 apart (one amplifier and two)', () => {
    expect(lookupPinout('TL071', 8)?.names).toEqual(['NC', 'IN-', 'IN+', 'VCC-', 'NC', 'OUT', 'VCC+', 'NC']);
    expect(lookupPinout('TL072', 8)?.names).toEqual(['1OUT', '1IN-', '1IN+', 'VCC-', '2IN+', '2IN-', '2OUT', 'VCC+']);
    expect(lookupPinout('LM358', 8)?.names).toEqual(['OUT1', 'IN1-', 'IN1+', 'V-', 'IN2+', 'IN2-', 'OUT2', 'V+']);
    // 2 回路のコンパレータ。電源のピンは `VCC` と `GND` (オペアンプ LM358 の `V+` `V-` ではない)。
    expect(lookupPinout('LM393', 8)?.names).toEqual(['1OUT', '1IN-', '1IN+', 'GND', '2IN+', '2IN-', '2OUT', 'VCC']);
    // CMOS のオペアンプ ×2。電源のピンは `VDD` と `VSS`、入力の印字に回路の字 (A・B) が入る。
    expect(lookupPinout('MCP6002-I/P', 8)?.names).toEqual(['VOUTA', 'VINA-', 'VINA+', 'VSS', 'VINB+', 'VINB-', 'VOUTB', 'VDD']);
  });

  test('names the SA612 mixer and its older spellings as printed on the NXP data sheet', () => {
    for (const model of ['SA612A', 'SA612AD', 'NE612AN', 'NE602', 'sa602a']) {
      const pinout = lookupPinout(model, 8);
      expect(pinout?.model, model).toBe('SA612');
      expect(pinout?.names, model).toEqual(['IN_A', 'IN_B', 'GND', 'OUT_A', 'OUT_B', 'OSC_B', 'OSC_E', 'VCC']);
    }
  });

  test('splits the two GAIN pins of the LM386 by their numbers so that each can be named', () => {
    // 印字は 1・8 番とも `GAIN`。利得の C をこの 2 本の間に付けるので、名前で指せるように分ける。
    for (const model of ['LM386', 'LM386N-1', 'LM386N-4']) {
      expect(lookupPinout(model, 8)?.names, model).toEqual(['GAIN1', '-INPUT', '+INPUT', 'GND', 'VOUT', 'VS', 'BYPASS', 'GAIN8']);
    }
  });

  test('names the CMOS counters and gates', () => {
    expect(lookupPinout('CD4017B', 16)?.names).toEqual([
      'Q5', 'Q1', 'Q0', 'Q2', 'Q6', 'Q7', 'Q3', 'VSS', 'Q8', 'Q4', 'Q9', 'CO', 'INH', 'CLOCK', 'RESET', 'VDD',
    ]);
    expect(lookupPinout('CD4040B', 16)?.names).toEqual([
      'Q12', 'Q6', 'Q5', 'Q7', 'Q4', 'Q3', 'Q2', 'VSS', 'Q1', 'CLOCK', 'R', 'Q9', 'Q8', 'Q10', 'Q11', 'VDD',
    ]);
    expect(lookupPinout('CD4069UB', 14)?.names).toEqual([
      'A', 'G', 'B', 'H', 'C', 'I', 'VSS', 'J', 'D', 'K', 'E', 'L', 'F', 'VDD',
    ]);
    const quad = ['A', 'B', 'J', 'K', 'C', 'D', 'VSS', 'E', 'F', 'L', 'M', 'G', 'H', 'VDD'];
    for (const model of ['CD4071B', 'CD4081B', 'CD4011B', 'CD4001B']) {
      expect(lookupPinout(model, 14)?.names).toEqual(quad);
    }
  });

  test('names the 74HC gates as printed on the TI data sheets (SN74HC04 / 08 / 32, N package)', () => {
    expect(lookupPinout('74HC04', 14)?.names).toEqual([
      '1A', '1Y', '2A', '2Y', '3A', '3Y', 'GND', '4Y', '4A', '5Y', '5A', '6Y', '6A', 'VCC',
    ]);
    const quad = ['1A', '1B', '1Y', '2A', '2B', '2Y', 'GND', '3Y', '3A', '3B', '4Y', '4A', '4B', 'VCC'];
    expect(lookupPinout('74HC08', 14)?.names).toEqual(quad);
    expect(lookupPinout('74HC32', 14)?.names).toEqual(quad);
    expect(lookupPinout('SN74HC04N', 14)?.model).toBe('74HC04');
  });

  test('names the CD4013B flip-flops, writing the barred outputs with a slash', () => {
    expect(lookupPinout('CD4013B', 14)?.names).toEqual([
      'Q1', '/Q1', 'CLOCK1', 'RESET1', 'D1', 'SET1', 'VSS', 'SET2', 'D2', 'RESET2', 'CLOCK2', '/Q2', 'Q2', 'VDD',
    ]);
  });

  test('names the CD4070B and CD40106B like the gates and inverters of the same series', () => {
    expect(lookupPinout('CD4070', 14)?.names).toEqual(lookupPinout('CD4071B', 14)?.names);
    expect(lookupPinout('CD4070', 14)?.model).toBe('CD4070B');
    expect(lookupPinout('CD40106', 14)?.names).toEqual(lookupPinout('CD4069UB', 14)?.names);
    expect(lookupPinout('CD40106', 14)?.model).toBe('CD40106B');
  });

  test('names the L293D with the commas of its enable pins dropped and the ground printed on four pins', () => {
    expect(lookupPinout('L293D', 16)?.names).toEqual([
      '12EN', '1A', '1Y', 'GROUND', 'GROUND', '2Y', '2A', 'VCC2', '34EN', '3A', '3Y', 'GROUND', 'GROUND', '4Y', '4A', 'VCC1',
    ]);
    expect(lookupPinout('L293DNE', 16)?.model).toBe('L293D');
  });

  test('names the MCP3008 as printed on the Microchip data sheet', () => {
    expect(lookupPinout('MCP3008', 16)?.names).toEqual([
      'CH0', 'CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6', 'CH7', 'DGND', 'CS/SHDN', 'DIN', 'DOUT', 'CLK', 'AGND', 'VREF', 'VDD',
    ]);
  });

  test('names the 74HC595 as printed on the TI data sheet (SCLS041J), the barred inputs without the bar', () => {
    expect(lookupPinout('74HC595', 16)?.names).toEqual([
      'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'GND', "QH'", 'SRCLR', 'SRCLK', 'RCLK', 'OE', 'SER', 'QA', 'VCC',
    ]);
    expect(lookupPinout('SN74HC595N', 16)?.model).toBe('74HC595');
  });

  test('names the CD4511B with the BCD inputs and the segment outputs told apart in any case', () => {
    expect(lookupPinout('CD4511B', 16)?.names).toEqual([
      'INB', 'INC', 'LT', 'BL', 'LE/STROBE', 'IND', 'INA', 'VSS', 'Oe', 'Od', 'Oc', 'Ob', 'Oa', 'Og', 'Of', 'VDD',
    ]);
    expect(lookupPinout('CD4511', 16)?.model).toBe('CD4511B');
    expect(lookupPinout('CD4511BE', 16)?.model).toBe('CD4511B');
  });

  test('names the ULN2003A as printed on the TI data sheet: inputs 1B-7B, GND, COM, outputs 7C-1C', () => {
    expect(lookupPinout('ULN2003A', 16)?.names).toEqual([
      '1B', '2B', '3B', '4B', '5B', '6B', '7B', 'GND', 'COM', '7C', '6C', '5C', '4C', '3C', '2C', '1C',
    ]);
    expect(lookupPinout('ULN2003', 16)?.model).toBe('ULN2003A');
    expect(lookupPinout('ULN2003APG', 16)?.model).toBe('ULN2003A');
    expect(lookupRole('ULN2003A')).toBe('7 回路のダーリントン (シンクドライバ)');
  });

  test('names the CD74HC283 as printed on the TI data sheet (SCHS176E)', () => {
    expect(lookupPinout('CD74HC283', 16)?.names).toEqual([
      'S1', 'B1', 'A1', 'S0', 'A0', 'B0', 'CIN', 'GND', 'COUT', 'S3', 'B3', 'A3', 'S2', 'A2', 'B2', 'VCC',
    ]);
    expect(lookupPinout('CD74HC283E', 16)?.model).toBe('CD74HC283');
    expect(lookupPinout('74HC283', 16)?.model).toBe('CD74HC283');
  });

  test('finds a model by any of its listed spellings and answers the first one', () => {
    expect(lookupPinout('NE555P', 8)?.model).toBe('NE555');
    expect(lookupPinout('CD4017', 16)?.model).toBe('CD4017B');
    expect(lookupPinout('CD4017BE', 16)?.model).toBe('CD4017B');
  });

  test('reads the model in any case, but the spelling must match whole', () => {
    expect(lookupPinout('ne555', 8)?.model).toBe('NE555');
    expect(lookupPinout('  NE555 ', 8)?.model).toBe('NE555');
    // 接尾辞を削らない — TL071 と TL072 を取り違えないため。
    expect(lookupPinout('TL07', 8)).toBeNull();
    expect(lookupPinout('NE555XYZ', 8)).toBeNull();
  });

  test('answers null when the number of pins does not match the package', () => {
    expect(lookupPinout('NE555', 14)).toBeNull();
    expect(lookupPinout('CD4017B', 8)).toBeNull();
  });

  test('answers null for no model, an unknown one and inherited names', () => {
    expect(lookupPinout(null, 8)).toBeNull();
    expect(lookupPinout('', 8)).toBeNull();
    expect(lookupPinout('LM9999', 8)).toBeNull();
    expect(lookupPinout('constructor', 8)).toBeNull();
    expect(lookupPinout('__proto__', 8)).toBeNull();
  });

  test('lists the models it knows, one spelling per row, optionally for one package', () => {
    const all = pinoutModels();

    // 並びは同梱の部品カードのファイルの名前の順 (52 の docs/160。ギャラリーの順にはこだわらない)。並びに依らず中身を見る。
    expect(all.length).toBe(121);
    expect(all).toEqual(expect.arrayContaining(['NE555', 'TLC555', 'LM358', '62256', '6116', '74HC245', '3SK291', 'KY-040', '74LS00']));
    expect(new Set(all).size).toBe(all.length);
    expect([...pinoutModels(3)].sort()).toEqual(['A1324', 'A3144', 'CFULA455', 'DS18B20', 'HC-SR501', 'LM35', 'SFELF10M7', 'SFU455B', 'SG90', 'TA7642']);
    expect([...pinoutModels(4)].sort()).toEqual(['3SK291', 'AE-DC-POWER-JACK-DIP', 'AE-PHONE-JACK-DIP', 'DHT11', 'HC-SR04', 'OSTA5131A', 'OSTAMA5B31A']);
    expect(pinoutModels(5)).toEqual(['KY-040']);
    expect([...pinoutModels(20)].sort()).toEqual(['74HC240', '74HC244', '74HC245', '74HC273', '74HC541', '74HC573', '74HC574']);
    expect([...pinoutModels(24)].sort()).toEqual(['6116', '74HC154']);
    expect([...pinoutModels(28)].sort()).toEqual(['62256', 'ATmega328P', 'PIC16F57', 'PIC16F886']);
    for (const model of ['74HC14', '74HC00', '74LS00', '74HC10', '74HC20', '74HC125', '74HC393', '74HC164', '74HC4066']) {
      expect(pinoutModels(14), model).toContain(model);
    }
    for (const model of ['74HC161', '74HC138', '74HC157', '74HC175', '74HC4060', '74HC85', '74HC4051']) {
      expect(pinoutModels(16), model).toContain(model);
    }
  });

  test('hands out the whole table with every spelling, for the cheat sheet', () => {
    const table = pinoutTable();
    expect(table.map((row) => row.models[0])).toEqual(pinoutModels());
    expect(table.find((row) => row.models[0] === 'NE555')?.models).toContain('NE555P');
    expect(table.every((row) => [3, 4, 5, 6, 7, 8, 14, 16, 18, 20, 24, 28].includes(row.names.length))).toBe(true);
    expect([...pinoutModels(6)].sort()).toEqual(['AE-PULSE-DIP-CN1', 'AE-PULSE-DIP-CN2']);
  });

  test('gives every pin a name that cannot be mistaken for a pin number or split by a space', () => {
    for (const model of pinoutModels()) {
      const names = lookupPinout(model, lookupCount(model))?.names ?? [];
      for (const name of names) {
        expect(name).not.toMatch(/^\d+$/);
        expect(name).toMatch(/^[\x21-\x7e]+$/);
        expect(name).not.toContain('.');
        expect(name).not.toContain(',');
      }
    }
  });

  test('never prints two names that differ only in case (the schematic reads pin names in any case)', () => {
    for (const model of pinoutModels()) {
      const names = [...new Set(lookupPinout(model, lookupCount(model))?.names ?? [])];
      const folded = new Set(names.map((name) => name.toUpperCase()));
      expect(folded.size, model).toBe(names.length);
    }
  });
});

describe('the counter, decoder, memory and bus chips of the CPU-like problem', () => {
  test('names the 74HC163 as printed on the TI data sheet (SCLS298D)', () => {
    expect(lookupPinout('74HC163', 16)?.names).toEqual([
      'CLR', 'CLK', 'A', 'B', 'C', 'D', 'ENP', 'GND', 'LOAD', 'ENT', 'QD', 'QC', 'QB', 'QA', 'RCO', 'VCC',
    ]);
    for (const model of ['SN74HC163', 'SN74HC163N', 'CD74HC163E', '74HC163N', 'sn74hc163n']) {
      expect(lookupPinout(model, 16)?.model, model).toBe('74HC163');
    }
    expect(lookupRole('74HC163')).toBe('4 ビット同期カウンタ (同期クリア)');
  });

  test('names the 74HC154 as printed on the TI data sheet (SCHS152D)', () => {
    const names = lookupPinout('74HC154', 24)?.names ?? [];
    expect(names).toHaveLength(24);
    expect(names.slice(0, 12)).toEqual(['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7', 'Y8', 'Y9', 'Y10', 'GND']);
    expect(names.slice(12)).toEqual(['Y11', 'Y12', 'Y13', 'Y14', 'Y15', 'E1', 'E2', 'A3', 'A2', 'A1', 'A0', 'VCC']);
    expect(lookupPinout('CD74HC154E', 24)?.model).toBe('74HC154');
    expect(lookupPinout('SN74HC154N', 24)?.model).toBe('74HC154');
    expect(lookupRole('74HC154')).toBe('4 → 16 デコーダ');
  });

  test('names the 62256 as printed on the Alliance AS6C62256 data sheet', () => {
    expect(lookupPinout('62256', 28)?.names).toEqual([
      'A14', 'A12', 'A7', 'A6', 'A5', 'A4', 'A3', 'A2', 'A1', 'A0', 'DQ0', 'DQ1', 'DQ2', 'VSS',
      'DQ3', 'DQ4', 'DQ5', 'DQ6', 'DQ7', 'CE', 'A10', 'OE', 'A11', 'A9', 'A8', 'A13', 'WE', 'VCC',
    ]);
    for (const model of ['AS6C62256', 'AS6C62256-55PCN', 'HM62256', 'HM62256B']) {
      expect(lookupPinout(model, 28)?.model, model).toBe('62256');
    }
    expect(lookupRole('AS6C62256-55PCN')).toBe('SRAM 32K×8');
  });

  test('names the 6116 as printed on the IDT6116SA data sheet', () => {
    expect(lookupPinout('6116', 24)?.names).toEqual([
      'A7', 'A6', 'A5', 'A4', 'A3', 'A2', 'A1', 'A0', 'IO0', 'IO1', 'IO2', 'GND',
      'IO3', 'IO4', 'IO5', 'IO6', 'IO7', 'CS', 'A10', 'OE', 'WE', 'A9', 'A8', 'VCC',
    ]);
    expect(lookupPinout('IDT6116SA', 24)?.model).toBe('6116');
    expect(lookupRole('6116')).toBe('SRAM 2K×8');
  });

  test('names the 74HC245 and 74HC273 as printed on the TI data sheets', () => {
    expect(lookupPinout('74HC245', 20)?.names).toEqual([
      'DIR', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'GND', 'B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2', 'B1', 'OE', 'VCC',
    ]);
    expect(lookupPinout('SN74HC245N', 20)?.model).toBe('74HC245');
    expect(lookupRole('74HC245')).toBe('8 ビット バス トランシーバ');
    expect(lookupPinout('74HC273', 20)?.names).toEqual([
      'CLR', '1Q', '1D', '2D', '2Q', '3Q', '3D', '4D', '4Q', 'GND', 'CLK', '5Q', '5D', '6D', '6Q', '7Q', '7D', '8D', '8Q', 'VCC',
    ]);
    expect(lookupPinout('CD74HC273E', 20)?.model).toBe('74HC273');
    expect(lookupRole('74HC273')).toBe('8 ビット D フリップフロップ (クリア付き)');
  });

  test('answers null when the package does not match', () => {
    expect(lookupPinout('74HC163', 14)).toBeNull();
    expect(lookupPinout('62256', 24)).toBeNull();
  });
});

/** 表の行のピンの本数 (8〜28 の DIP のどれか)。 */
function lookupCount(model: string): number {
  return [8, 14, 16, 20, 24, 28].find((count) => lookupPinout(model, count) !== null) ?? 0;
}

describe('lookupRole', () => {
  test('names what the chip does, the way its datasheet title says it', () => {
    expect(lookupRole('CD4081')).toBe('2 入力 AND ×4');
    expect(lookupRole('cd4069ube')).toBe('NOT ×6');
    expect(lookupRole('NE555')).toBe('タイマー');
  });

  test('says nothing for a model that is not in the table', () => {
    expect(lookupRole('XYZ123')).toBeNull();
    expect(lookupRole(null)).toBeNull();
  });

  test('gives every row of the table a role', () => {
    for (const row of pinoutTable()) expect(row.role, row.models[0]).not.toBe('');
  });
});

describe('3SK291 (面実装の 4 ピン)', () => {
  test('names the four pins in the numbering of the SMQ package', () => {
    expect(lookupPinout('3SK291', 4)?.names).toEqual(['G1', 'G2', 'D', 'S']);
  });

  test('is not a 4 pin chip of any other size', () => {
    expect(lookupPinout('3SK291', 8)).toBeNull();
  });

  test('carries the real size of the SMQ body and its marking', () => {
    // 東芝の外形図 2-3J1A: 2.9 mm 角、胴の幅 1.5 mm、ピンの間隔 1.9 mm、4 番だけ 0.6 mm。
    expect(lookupPinout('3SK291', 4)?.chip).toEqual({
      length: 2.9, width: 1.5, span: 2.9, pitch: 1.9, lead: 0.4, wide: { pin: 4, lead: 0.6 }, mark: 'U.F',
    });
  });

  test('leaves through-hole chips without a surface-mount body', () => {
    expect(lookupPinout('NE555', 8)?.chip).toBeUndefined();
  });
});


describe('SFU455B (1 列 3 ピンのセラミックフィルタ)', () => {
  test('names the three pins in the order a (input), b (ground), c (output)', () => {
    expect(lookupPinout('SFU455B', 3)?.names).toEqual(['IN', 'GND', 'OUT']);
  });

  test('answers to the other spellings and carries the orange look', () => {
    for (const model of ['SFU455A', 'sfu455']) expect(lookupPinout(model, 3)?.model, model).toBe('SFU455B');
    expect(lookupPinout('SFU455B', 3)?.look).toMatchObject({ body: '#e8842a' });
  });

  test('is not a 4 pin chip, and a plain chip has no look', () => {
    expect(lookupPinout('SFU455B', 4)).toBeNull();
    expect(lookupPinout('3SK291', 4)?.look).toBeUndefined();
  });
});

describe('表の全部の行', () => {
  // 電源のピンを持たない部品 (トランジスタ・フィルタを変換基板や 1 列で載せた物、コネクタ)。
  // 電源の無い 1 列の部品 (オーディオジャックのキット・フルカラー LED) も外す。
  const NO_SUPPLY = ['3SK291', 'SFU455B', 'AE-RJ-45-LAN-DIP-A', 'AE-PULSE-DIP-CN1', 'AE-PULSE-DIP-CN2', 'AE-PHONE-JACK-DIP', 'OSTA5131A', 'OSTAMA5B31A'];
  // 姿 (`look`) を持つ行は 1 列の部品 (フィルタ・モジュール・センサ) で、本数は偶数でなくてよい。
  const isEvenChip = (row: { look?: unknown }) => row.look === undefined;
  const SUPPLY = /^(V|GND|AGND|DGND|GROUND)/;

  test('has an even number of pins between 4 and 40, and no empty or spaced name', () => {
    for (const row of pinoutTable()) {
      const model = row.models[0];
      if (isEvenChip(row)) expect(row.names.length % 2, model).toBe(0);
      expect(row.names.length, model).toBeGreaterThanOrEqual(3);
      expect(row.names.length, model).toBeLessThanOrEqual(40);
      expect(row.names.every((name) => name.trim() !== '' && !/\s/.test(name)), model).toBe(true);
    }
  });

  test('has a supply pin and a ground pin unless it is a bare transistor', () => {
    for (const row of pinoutTable().filter((one) => !NO_SUPPLY.includes(one.models[0] ?? ''))) {
      expect(row.names.some((name) => SUPPLY.test(name)), row.models[0]).toBe(true);
      expect(row.names.some((name) => /^(GND|AGND|DGND|GROUND|VSS|VEE|VCC-|V-)/.test(name)), `${row.models[0]} ground`).toBe(true);
    }
  });

  test('spells a model once per row, in capitals for the representative', () => {
    const seen = new Set<string>();
    for (const row of pinoutTable()) {
      for (const model of row.models) {
        expect(seen.has(model.toUpperCase()), model).toBe(false);
        seen.add(model.toUpperCase());
      }
    }
  });
});

describe('ロジック IC のピンの名前 (TI のデータシートから写したもの)', () => {
  test.each([
    ['74HC14', 14, ['1A', '1Y', '2A', '2Y', '3A', '3Y', 'GND', '4Y', '4A', '5Y', '5A', '6Y', '6A', 'VCC']],
    ['74HC20', 14, ['1A', '1B', 'NC', '1C', '1D', '1Y', 'GND', '2Y', '2A', '2B', 'NC', '2C', '2D', 'VCC']],
    ['74HC85', 16, ['B3', 'LTIN', 'EQIN', 'GTIN', 'GTOUT', 'EQOUT', 'LTOUT', 'GND', 'B0', 'A0', 'B1', 'A1', 'A2', 'B2', 'A3', 'VCC']],
    ['74HC138', 16, ['A', 'B', 'C', 'G2A', 'G2B', 'G1', 'Y7', 'GND', 'Y6', 'Y5', 'Y4', 'Y3', 'Y2', 'Y1', 'Y0', 'VCC']],
    ['74HC244', 20, ['1OE', '1A1', '2Y4', '1A2', '2Y3', '1A3', '2Y2', '1A4', '2Y1', 'GND', '2A1', '1Y4', '2A2', '1Y3', '2A3', '1Y2', '2A4', '1Y1', '2OE', 'VCC']],
  ])('names the pins of %s in the order of the package', (model, pins, names) => {
    expect(lookupPinout(model, pins)?.names).toEqual(names);
  });

  test('keeps the pins of 74HC161 in the order of 74HC163 (only the clear differs)', () => {
    expect(lookupPinout('74HC161', 16)?.names).toEqual(lookupPinout('74HC163', 16)?.names);
  });

  test('reads the spellings of the manufacturers that print the same pins', () => {
    for (const [one, other] of [['74HC14', 'SN74HC14N'], ['74HC194', 'CD74HC194E'], ['74HC4051', 'CD74HC4051E']] as const) {
      expect(lookupPinout(other, lookupPinout(one, 14)?.names.length ?? lookupPinout(one, 16)?.names.length ?? 0)?.names)
        .toEqual((lookupPinout(one, 14) ?? lookupPinout(one, 16))?.names);
    }
  });

  test('calls the NC pins of 74HC20 and 74HC30 by number (the name is shared)', () => {
    expect(lookupPinout('74HC30', 14)?.names.filter((name) => name === 'NC')).toHaveLength(3);
  });
});

describe('ゲートの回路ごとのピンの番号', () => {
  test('derives the units of a quad two-input gate from the printed names', () => {
    expect(lookupGateUnits('74HC00')).toEqual([
      { inputs: [1, 2], output: 3 },
      { inputs: [4, 5], output: 6 },
      { inputs: [9, 10], output: 8 },
      { inputs: [12, 13], output: 11 },
    ]);
  });

  test('gives the TTL 74LS00 the same units as the 74HC00, as its own row', () => {
    expect(lookupGateUnits('SN74LS00N')).toEqual(lookupGateUnits('74HC00'));
    expect(lookupPinout('74LS00', 14)?.names).toEqual(lookupPinout('74HC00', 14)?.names);
    expect(lookupRole('74LS00', 'en')).toBe('2-input NAND ×4');
    expect(pinoutTable().find((row) => row.models.includes('74HC00'))?.models).not.toContain('74LS00');
  });

  test('puts the output of a NOR first on the package', () => {
    expect(lookupGateUnits('74HC02')?.[0]).toEqual({ inputs: [2, 3], output: 1 });
  });

  test('reads the six inverters, the three input gates and the single 8 input gate', () => {
    expect(lookupGateUnits('74HC14')).toHaveLength(6);
    expect(lookupGateUnits('74HC14')?.[0]).toEqual({ inputs: [1], output: 2 });
    expect(lookupGateUnits('74HC10')).toHaveLength(3);
    expect(lookupGateUnits('74HC10')?.[0]).toEqual({ inputs: [1, 2, 13], output: 12 });
    expect(lookupGateUnits('74HC30')).toEqual([{ inputs: [1, 2, 3, 4, 5, 6, 11, 12], output: 8 }]);
  });

  test('reads the six inverters of the 74HC04 whose role is written NOT', () => {
    expect(lookupGateUnits('74HC04')).toHaveLength(6);
    expect(lookupGateUnits('74HC04')?.[3]).toEqual({ inputs: [9], output: 8 });
  });

  test('pairs the letters of the CD4000 gates: inputs first, then the outputs in order', () => {
    expect(lookupGateUnits('CD4011B')).toEqual([
      { inputs: [1, 2], output: 3 },
      { inputs: [5, 6], output: 4 },
      { inputs: [8, 9], output: 10 },
      { inputs: [12, 13], output: 11 },
    ]);
    expect(lookupGateUnits('CD4069UB')?.[1]).toEqual({ inputs: [3], output: 4 });
    expect(lookupGateUnits('CD4069UB')).toHaveLength(6);
  });

  test('reads the buffers with an enable pin as one input gates', () => {
    expect(lookupGateUnits('74HC125')?.[0]).toEqual({ inputs: [2], output: 3 });
  });

  test('is null for a part that is not a gate, an unknown model and none', () => {
    for (const model of ['74HC74', '74HC595', '74HC163', '74HC244', 'NE555', 'LM9999', null]) {
      expect(lookupGateUnits(model), String(model)).toBeNull();
    }
  });
});

describe('1 列のモジュール・センサ (KY-040・HC-SR04・SG90・DHT11)', () => {
  test.each([
    ['KY-040', 5, ['CLK', 'DT', 'SW', 'VCC', 'GND']],
    ['HC-SR04', 4, ['VCC', 'TRIG', 'ECHO', 'GND']],
    ['SG90', 3, ['GND', 'VCC', 'SIG']],
    ['DHT11', 4, ['VCC', 'DATA', 'NC', 'GND']],
  ] as const)('%s is %i pins in a row with a look', (model, count, names) => {
    const found = lookupPinout(model, count);
    expect(found?.names).toEqual(names);
    expect(found?.look?.body).toBeTruthy();
    expect(lookupPinout(model, count + 1)).toBeNull();
  });

  test('accepts the spellings people actually type', () => {
    expect(lookupPinout('ky040', 5)?.model).toBe('KY-040');
    expect(lookupPinout('hcsr04', 4)?.model).toBe('HC-SR04');
    expect(lookupPinout('MG90S', 3)?.model).toBe('SG90');
  });
});

describe('教科書で使う 3 本足の IC・センサ・フィルタと 8 ピンの温度センサ', () => {
  test.each([
    ['HC-SR501', 3, ['VCC', 'OUT', 'GND']],
    ['TA7642', 3, ['GND', 'IN', 'OUT']],
    ['A3144', 3, ['VCC', 'GND', 'OUT']],
    ['A1324', 3, ['VCC', 'GND', 'VOUT']],
    ['LM35', 3, ['VS', 'VOUT', 'GND']],
    ['SFELF10M7', 3, ['IN', 'GND', 'OUT']],
    ['CFULA455', 3, ['IN', 'GND', 'OUT']],
  ] as const)('%s is %i pins in a row with a look', (model, count, names) => {
    const found = lookupPinout(model, count);
    expect(found?.names).toEqual(names);
    expect(found?.look?.body).toBeTruthy();
    expect(lookupPinout(model, count + 1)).toBeNull();
  });

  test.each([
    ['LM75', ['SDA', 'SCL', 'OS', 'GND', 'A2', 'A1', 'A0', 'VS']],
    ['MCP9808', ['SDA', 'SCL', 'ALERT', 'GND', 'A2', 'A1', 'A0', 'VDD']],
    ['ISO7721', ['VCC1', 'OUTA', 'INB', 'GND1', 'GND2', 'OUTB', 'INA', 'VCC2']],
  ] as const)('%s is an 8 pin chip without a look', (model, names) => {
    const found = lookupPinout(model, 8);
    expect(found?.names).toEqual(names);
    expect(found?.look).toBeUndefined();
  });

  test('reads the 8 pin packages of ISO7721 but not the default-low F version', () => {
    expect(lookupPinout('ISO7721DR', 8)?.model).toBe('ISO7721');
    expect(lookupPinout('ISO7721DWVR', 8)?.model).toBe('ISO7721');
    // F は並びが同じでも、入力の側の電源が切れたときの出力が L。同じ部品として描かない。
    expect(lookupPinout('ISO7721FDR', 8)).toBeNull();
    // DW は 16 ピンで番号が違う。
    expect(lookupPinout('ISO7721DWR', 8)).toBeNull();
  });

  test('accepts the suffixed spellings on the parts lists of the workbook', () => {
    expect(lookupPinout('LM35DZ', 3)?.model).toBe('LM35');
    expect(lookupPinout('A1324LUA-T', 3)?.model).toBe('A1324');
    expect(lookupPinout('OH3144', 3)?.model).toBe('A3144');
    expect(lookupPinout('SFELF10M7FA00-B0', 3)?.model).toBe('SFELF10M7');
    expect(lookupPinout('CFULA455KE4A', 3)?.model).toBe('CFULA455');
    expect(lookupPinout('hcsr501', 3)?.model).toBe('HC-SR501');
  });

  test.each([
    ['GY-9833', 7, ['VCC', 'DGND', 'SDATA', 'SCLK', 'FSYNC', 'AGND', 'OUT']],
    ['ADAFRUIT-1782', 8, ['VDD', 'GND', 'SCL', 'SDA', 'ALERT', 'A0', 'A1', 'A2']],
    ['ADAFRUIT-2045', 7, ['CLK0', 'CLK1', 'CLK2', 'SCL', 'SDA', 'GND', 'VIN']],
  ] as const)('the module %s is %i pins in a row with a look', (model, count, names) => {
    const found = lookupPinout(model, count);
    expect(found?.names).toEqual(names);
    expect(found?.look?.body).toBeTruthy();
  });

  test('keeps the MCP9808 chip and its breakout apart', () => {
    expect(lookupPinout('MCP9808', 8)?.names[0]).toBe('SDA');
    expect(lookupPinout('MCP9808-BREAKOUT', 8)?.names[0]).toBe('VDD');
    expect(lookupPinout('gy9833', 7)?.model).toBe('GY-9833');
    // CJMCU-9833 の名の基板は並びが違う品が多いので、別名にしない。
    expect(lookupPinout('CJMCU-9833', 7)).toBeNull();
  });

  test('reads the Si5351A breakout by its Adafruit number, its generic name and the purple clone', () => {
    // 並びは Adafruit の基板データ (シルクの左から 0 1 2 SCL SDA GND VIN)。数字だけの印字は番号と割れるので CLK を付ける。
    for (const model of ['ADAFRUIT-2045', 'SI5351A-BREAKOUT', 'CJMCU-5351', 'adafruit-2045']) {
      expect(lookupPinout(model, 7)?.model, model).toBe('ADAFRUIT-2045');
    }
    expect(lookupPinout('ADAFRUIT-2045', 7)?.names.some((name) => /^\d+$/.test(name))).toBe(false);
    // 確かめていない名前 (GY-SI5351) は別名にしない。
    expect(lookupPinout('GY-SI5351', 7)).toBeNull();
    expect(lookupRole('ADAFRUIT-2045', 'en')).toBe('I2C clock generator breakout (Si5351A)');
  });

  test('keeps the Akizuki Si5351A module apart: a DIP-8 shaped board with its own order', () => {
    // 秋月の説明書 (AE-Si5351A.PDF) の端子説明の表。7.62 mm 幅・2.54 mm ピッチの 8 本で、番号は DIP と同じ回り方。
    const names = ['VDDO', 'SCL', 'SDA', 'GND', 'CLK0', 'CLK1', 'CLK2', 'VDD'];
    for (const model of ['AE-SI5351A-B', 'AE-SI5351A', '110679', 'AE-Si5351A-B']) {
      expect(lookupPinout(model, 8)?.names, model).toEqual(names);
    }
    expect(lookupPinout('AE-SI5351A-B', 8)?.look).toBeUndefined();
    expect(lookupPinout('AE-SI5351A-B', 7)).toBeNull();
    expect(lookupPinout('ADAFRUIT-2045', 8)).toBeNull();
    expect(lookupRole('AE-SI5351A-B', 'en')).toBe('clock generator module (Si5351A, DIP-8 shape)');
  });

  test('names the role in English too', () => {
    expect(lookupRole('A3144', 'en')).toBe('Hall-effect switch (open collector)');
    expect(lookupRole('LM75', 'en')).toBe('I2C temperature sensor');
  });
});

describe('RJ45 の DIP 化キット (秋月 105404、AE-RJ-45-LAN-DIP-A)', () => {
  test('is 8 pins in a row named after the jack pins, with a look', () => {
    const found = lookupPinout('AE-RJ-45-LAN-DIP-A', 8);
    expect(found?.names).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
    expect(found?.look?.body).toBeTruthy();
    expect(lookupPinout('AE-RJ-45-LAN-DIP-A', 10)).toBeNull();
  });

  test('accepts the kit name and the shop code', () => {
    for (const model of ['AE-RJ-45-LAN-DIP-A-KIT', '105404', 'ae-rj-45-lan-dip-a']) {
      expect(lookupPinout(model, 8)?.model, model).toBe('AE-RJ-45-LAN-DIP-A');
    }
    expect(lookupRole('105404')).toContain('RJ45');
  });

  test('carries the outline of the kit board and the jack', () => {
    const module = lookupPinout('105404', 8)?.module;
    expect(module).toMatchObject({ along: 25.36, across: 15, mark: 'RJ45' });
    expect(lookupPinout('HC-SR04', 4)?.module).toBeUndefined();
  });

  test('is listed with the other 8-pin rows', () => {
    expect(pinoutModels(8)).toContain('AE-RJ-45-LAN-DIP-A');
  });
});

describe('秋月の定番から足した行 (52 の docs/140)', () => {
  test('names the PIC pins by their ports, with VDD and VSS where the datasheet prints them', () => {
    expect(lookupPinout('PIC12F683', 8)?.names).toEqual(['VDD', 'GP5', 'GP4', 'GP3', 'GP2', 'GP1', 'GP0', 'VSS']);
    expect(lookupPinout('PIC12F1822', 8)?.names[3]).toBe('RA3');
    expect(lookupPinout('PIC16F84A', 18)?.names[3]).toBe('MCLR');
    for (const model of ['PIC16F628A', 'PIC16F88', 'PIC16F1827']) {
      expect(lookupPinout(model, 18)?.names.slice(0, 5), model).toEqual(['RA2', 'RA3', 'RA4', 'RA5', 'VSS']);
    }
    for (const model of ['PIC16F886', 'PIC16F1938', 'PIC16F18857']) {
      const names = lookupPinout(model, 28)?.names ?? [];
      expect(names[0], model).toBe('RE3');
      expect([names[7], names[18], names[19]], model).toEqual(['VSS', 'VSS', 'VDD']);
    }
    // 16F57 は電源の位置がほかの 28 ピンと違う。
    expect(lookupPinout('PIC16F57', 28)?.names.slice(0, 5)).toEqual(['T0CKI', 'VDD', 'NC', 'VSS', 'NC']);
  });

  test('gives the jack kits the pins of their single header, and draws their board and jack', () => {
    const dc = lookupPinout('AE-DC-POWER-JACK-DIP', 4);
    expect(dc?.names).toEqual(['GND', 'NC', 'NC', 'VIN']);
    expect(dc?.module?.mark).toBe('DC');
    expect(lookupPinout('105148', 4)?.names).toEqual(dc?.names);
    const phone = lookupPinout('AE-PHONE-JACK-DIP', 4);
    expect(phone?.names).toEqual(['R', 'GND', 'GND', 'L']);
    expect(phone?.module?.across).toBe(18);
  });

  test('puts the common lead third on both RGB LEDs, only the polarity differing', () => {
    expect(lookupPinout('OSTA5131A', 4)?.names).toEqual(['G', 'B', 'K', 'R']);
    expect(lookupPinout('OSTAMA5B31A', 4)?.names).toEqual(['G', 'B', 'A', 'R']);
  });
});
