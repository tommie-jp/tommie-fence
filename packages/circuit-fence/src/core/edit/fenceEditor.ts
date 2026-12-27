import { listFences } from './fenceList.ts';
import { partFields, setField } from './field.ts';
import type { PartField } from './field.ts';
import { nameOfHandle } from './handles.ts';
import { ercOf, issuesOf, problemsOf, renderIssues, shiftIssues } from './issues.ts';
import { aimAt, fenceAt, gridMap, partCells } from './map.ts';
import { renderMapHtml } from './mapSvg.ts';
import { duplicatePart, insertPart, insertWire, nextPartId } from './insert.ts';
import { KICAD } from '../kicadPart.ts';
import { kicadRefOf, nextKicadId } from './kicadType.ts';
import { movePart, partSpans, stepCell, stepsTo } from './move.ts';
import { renderPalette, renderTypeOptions } from './palette.ts';
import { movePoint, nodeSpans } from './point.ts';
import { deletePart, deleteWire } from './remove.ts';
import { flipPart, turnPart } from './turn.ts';
import { extractCircuitFences } from '../fences.ts';
import { formatAddress, parseAddress } from '../model/address.ts';
import type { Address } from '../model/address.ts';
import { readPinReference } from '../parser/pinReference.ts';
import type { Endpoint } from '../types.ts';
import { renamePart } from './rename.ts';
import type { MapLook } from './mapSvg.ts';
import { editorWithCards } from 'fence-kit';
import type { CardSource, EditResult, FenceEditor, NewPart } from 'fence-kit';
import { isWireHandle, renderColorOptions, setWireField, wireFields, moveWireEnd } from './wireField.ts';
import {
  deleteNote, duplicateNote, flipNote, isNoteHandle, moveNote, noteCells, noteFields, noteLineOf, noteSpans, noteText,
  setNoteField, turnNote,
} from './note.ts';
import { isNodeHandle, nameNode, nodeFields, nodeSpellOf } from './pointName.ts';

/**
 * circuit フェンスの編集エンジンを、殻が求める形 (`FenceEditor`) に束ねる。
 *
 * **ここが番地の綴りを知る唯一の場所**になる。殻は文字列で話し、読めない綴りは
 * この中で断って行番号つきのお知らせにする (今まで `session.ts` が
 * `parseAddress` を 7 か所で呼んでいたのを、こちらへ寄せた)。
 */

/** 番地として読めなかったときの断り。**綴りをそのまま見せる** (直す手がかり)。 */
const unreadable = (written: string): EditResult =>
  ({ ok: false, error: { message: `番地として読めません: ${written}`, line: null } });

/**
 * 配線の端 1 つ。**番地として読める綴りは番地**で、そうでなければピンとして読む
 * (文法の `readEndpoint` と同じ順)。どちらでもなければ null。
 */
function endpointOf(written: string): Endpoint | null {
  const at = parseAddress(written);
  if (at !== null) return { kind: 'cell', address: at };

  // 升目で押したピンはそのまま `wires:` の端として書かれるので、文法の読み手と同じ決まりで受ける。
  const pin = readPinReference(written);
  return pin === null ? null : { kind: 'pin', ...pin };
}

/** 書ける欄。ほかの綴りが来たら断る (webview からの知らせは信用しない)。 */
const FIELDS: readonly string[] = ['type', 'value', 'label'];

/**
 * 升目の見た目を**描くたびに読む**。設定は動かしている最中に変えられるので、
 * 作るときに 1 度読むと、変えても次に開き直すまで効かない。
 */
export type LookSource = () => MapLook;

const PLAIN: LookSource = () => ({});

/** 殻を作るときの選び。`cards` は開いている文書の部品カード (52 の docs/158)。 */
export type CircuitEditorOptions = { readonly cards?: CardSource };

export function createCircuitEditor(look: LookSource = PLAIN, options: CircuitEditorOptions = {}): FenceEditor {
  return editorWithCards(plainCircuitEditor(look), options.cards);
}

function plainCircuitEditor(look: LookSource): FenceEditor {
  /** 番地の並びを読む。1 つでも読めなければ、その綴りを名指して断る。 */
  const addresses = (written: readonly string[]): readonly Address[] | string => {
    const parsed = written.map((one) => parseAddress(one));
    const bad = parsed.indexOf(null);
    return bad >= 0 ? (written[bad] ?? '') : (parsed as readonly Address[]);
  };

  return {
    language: 'circuit',

    fences: listFences,
    fenceAt,
    firstFence: (markdown) => extractCircuitFences(markdown)[0] ?? null,

    view: (source, fenceLine) => {
      const issues = issuesOf(source);
      // **絵に印を付けるのは読めなかった行だけ。** お知らせは読めているので、
      // 同じ赤で囲むと「間違い」に見えてしまう (帯には別の色で並ぶ)。
      const bad = new Set(
        issues
          .filter((issue) => issue.kind === 'error')
          .map((issue) => issue.error.line)
          .filter((line): line is number => line !== null),
      );
      // **ERC は数えるだけで、広げるかは殻が決める** (帯の「検査 N」の釦)。
      const erc = ercOf(source);
      return {
        map: renderMapHtml(gridMap(source), bad, look()),
        // 帯は Markdown の行で出す。押すとそこへ飛べる (フェンスの中の行では飛べない)。
        // 承知したお知らせ (`expect:`) は帯に出さない。Problems (`problemsOf`) には Hint で残る
        issues: renderIssues(shiftIssues(issues.filter((issue) => issue.error.expected === undefined), fenceLine)),
        erc: { count: erc.length, html: renderIssues(shiftIssues(erc, fenceLine)) },
      };
    },

    problems: problemsOf,

    aimAt: (source, line, column) => {
      const aim = aimAt(source, line, column);
      if (aim === null) return null;
      // **殻へは文字列で返す** (番地の型を持ち込ませない)。
      const id = aim.kind === 'part' ? aim.id
        : aim.kind === 'node' ? formatAddress(aim.address)
          : String(aim.line);
      return { kind: aim.kind, id };
    },

    spansOf: (source, what, id) => {
      if (isNoteHandle(id)) return noteSpans(source, id);
      if (what !== 'node') return partSpans(source, id);
      const at = parseAddress(id);
      return at === null ? [] : nodeSpans(source, at);
    },

    fieldsOf: (source, handle) => {
      if (isNoteHandle(handle)) return noteFields(source, handle);
      if (isWireHandle(handle)) return wireFields(source, handle);
      // **節点にも欄がある** (名前)。`points:` の 1 行と、その交点を書いている
      // 綴りの両方を書き換える道 (`pointName.ts`)。
      if (isNodeHandle(handle)) return nodeFields(source, handle);
      return partFields(source, handle);
    },
    // 注釈には名前が無いので、名札は行番号。人に見せるときは「注釈」と呼ぶ。
    nameOf: (handle) => (
      isNoteHandle(handle)
        ? `注釈 (${noteLineOf(handle) ?? '?'} 行目)`
        : isNodeHandle(handle)
        ? `交点 ${nodeSpellOf(handle) ?? '?'}`
        : nameOfHandle(handle)
    ),
    // 写せる字を持つのは `text` の注釈だけ (右クリックの「テキストコピー」)。
    textOf: (source, handle) => (isNoteHandle(handle) ? noteText(source, handle) : null),
    nextId: (source, type) => {
      const ref = kicadRefOf(type);
      return ref === null ? nextPartId(source, type) : nextKicadId(source, ref);
    },
    cellsOf: (source, handle) => (isNoteHandle(handle) ? noteCells(source, handle) : partCells(source, handle)),
    // 配線は `-|` / `|-` で折れる (`Shift` を押しながら放す)。
    foldsWire: true,
    // 交点の間は組で書く (`b3h0` は行が 0.7 下)。組 1 つが小数第 1 位なので、
    // 升目は 1/10 升まで。2 桁目 (1/100) が要る図は手で書く (52 の docs/23)。
    fine: 10,
    step: stepCell,
    stepsTo,

    palette: renderPalette,
    typeNames: renderTypeOptions,
    colorNames: renderColorOptions,

    movePart: (source, handle, to, trial) => {
      const at = parseAddress(to);
      if (at === null) return unreadable(to);
      if (isNoteHandle(handle)) return moveNote(source, handle, at);
      return movePart(source, handle, at, trial?.preview === true);
    },

    movePoint: (source, from, to, trial) => {
      const at = parseAddress(from);
      const target = parseAddress(to);
      if (at === null) return unreadable(from);
      if (target === null) return unreadable(to);
      return movePoint(source, at, target, trial?.preview === true);
    },

    addPart: (source, part: NewPart) => {
      const at = addresses(part.at);
      const ref = kicadRefOf(part.type);
      return typeof at === 'string'
        ? unreadable(at)
        : insertPart(source, {
          id: part.id,
          type: ref === null ? part.type : KICAD,
          ...(ref === null ? {} : { value: ref }),
          at,
          turn: part.turn ?? 0,
          flip: part.flip ?? false,
          preview: part.preview ?? false,
        });
    },

    addWire: (source, from, to, operator) => {
      const at = endpointOf(from);
      const target = endpointOf(to);
      if (at === null) return unreadable(from);
      if (target === null) return unreadable(to);
      const how = operator === '-|' || operator === '|-' ? operator : '--';
      return insertWire(source, at, target, how);
    },

    deletePart: (source, handle) => (isNoteHandle(handle) ? deleteNote(source, handle) : deletePart(source, handle)),
    // 掴んだ端だけを付け替える (もう片方も色も動かない)。
    moveWireEnd: (source, handle, end, to) => moveWireEnd(source, handle, end, to),
    deleteWire,
    // **節点の名前は `points:` の 1 行**。部品の改名とは書く場所が違う。
    rename: (source, handle, to) => (
      isNodeHandle(handle) ? nameNode(source, handle, to) : renamePart(source, handle, to)
    ),

    setField: (source, handle, field, text) => (
      isNoteHandle(handle)
        ? setNoteField(source, handle, field, text)
        : isWireHandle(handle)
        ? setWireField(source, handle, field, text)
        : FIELDS.includes(field)
        ? setField(source, handle, field as PartField, text)
        : { ok: false, error: { message: `書き換えられない欄です: ${field}`, line: null } }
    ),

    duplicate: (source, handle, id) => (isNoteHandle(handle) ? duplicateNote(source, handle) : duplicatePart(source, handle, id)),
    turn: (source, handle, quarters) => (
      isNoteHandle(handle) ? turnNote(source, handle, quarters) : turnPart(source, handle, quarters)
    ),
    flip: (source, handle) => (isNoteHandle(handle) ? flipNote(source, handle) : flipPart(source, handle)),
  };
}
