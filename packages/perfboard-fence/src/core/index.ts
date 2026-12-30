import { invisibleNotes, netProblems, applyExpectations, deviceWireColor, element, hasSheets, layerMarker, normalizeNewlines, num, renderSheets, resolveLang, splitSheets, withCards, swallowedNotes, withoutExpected } from 'fence-kit';
import { perfboardScene } from './render/scene.ts';
import { attachSourceText } from './errors.ts';
import { createLayout } from './model/layout.ts';
import type { Band } from './model/layout.ts';
import { holesLineOf } from './edit/block.ts';
import type { HolesLine } from './edit/block.ts';
import { parseFence } from './parser/parseFence.ts';
import { placeParts } from './placement/place.ts';
import { renderAxisLabels, renderPlate } from './render/board.ts';
import { rowLabelShifts as rowLabelShiftsOf, shiftedLabelPoints } from './render/rowLabelShift.ts';
import { wireObstacle } from './render/wires.ts';
import { renderSlots } from './render/slots.ts';
import { jointsOnTop, renderJoints } from './render/joints.ts';
import { renderHits } from './render/hits.ts';
import { renderParts } from './render/parts.ts';
import { renderLeadWires } from './render/leadWires.ts';
import { WIRE_WIDTH, renderDeviceWires, renderWires } from './render/wires.ts';
import { crossingPoints } from './render/crossings.ts';
import { renderTitle } from './render/title.ts';
import { NOTE_SIDE_PAD, noteBands, noteOverhang, renderNotes } from './render/notes.ts';
import { hatchDefs } from './render/hatch.ts';
import { legendColors, legendSize, paintedColors, renderLegend } from './render/legend.ts';
import { ledLegendBandSize, renderLedLegend } from './render/ledLegend.ts';
import { composeView, resolveView } from './render/view.ts';
import { boardRow, partsIcons, partsListSize, partsListing, renderPartsList } from './render/partsList.ts';
import { renderSourceListing, sourceBandSize, sourceListing } from './render/sourceListing.ts';
import { backSideLayout, renderBackSide } from './render/backSide.ts';
import { deviceBandHeight, deviceOverhang, layoutDevices, renderDevices } from './render/devices.ts';
import { membersOf, netlistOf, pinRef as refOfPin, resolveWires } from './wiring/wiring.ts';
import { cableMargins, cableOverhang, cableRows, planCables, renderCables } from './render/usbCable.ts';
import { unnamedDipNotices } from './parts/pinout.ts';
import { onboardNotices } from './parts/onboardNotices.ts';
import { toroidNotices } from './parts/toroidNotices.ts';
import { checkErc } from './erc/erc.ts';
import { checkFit } from './placement/collide.ts';
import { connectorOverhang, drawnExtent, moduleOverhang } from './placement/geometry.ts';
import { holeStrip, slotEdges } from './model/board.ts';
import { formatAddress, isCrossing, parseAddress } from './model/address.ts';
import { offBoardReason } from './model/board.ts';
import { fenceError, notice, safeToken, shiftErrors } from './errors.ts';
import { renderDocument } from './render/document.ts';
import { renderErrorBanner } from './render/errorHtml.ts';
import { resolveStyle, themeForBoard } from './render/theme.ts';
import type {
  Address, Board, FenceError, PartSpec, PointSpec, Rect, ResolvedNote, RoutedWire,
} from './types.ts';
import type { CardTable, Lang, LayerOption, Net, Scene, SheetExtras } from 'fence-kit';

/** 行の無いものを先に、あとは行の順に。同じ行なら見つけた順を保つ。 */
const byLine = (errors: readonly FenceError[]): FenceError[] =>
  [...errors].sort((a, b) => (a.line ?? 0) - (b.line ?? 0));

export type RenderResult = {
  /**
   * それ自体で完結した SVG。外部リソースもスクリプトも参照しない。
   *
   * **基板は必ず描く。** 読めなかった行があっても、`board:` が書かれていなくても、
   * 読めた所まで組んで返す (52 の docs/54)。読めなかった行は `errors` に出る。
   */
  readonly svg: string;
  /**
   * 穴と配線から導いたネットリスト。意図した回路との突き合わせに使える。
   * svg と違い**エスケープしていない生のデータ**なので、画面に出す側で必ず
   * エスケープすること。
   */
  readonly netlist: readonly Net[];
  /** 読めなかったところ。行番号と、行の中身と、綴りを指す印を持つ。 */
  readonly errors: readonly FenceError[];
  /** 読めてはいるが、思ったとおりには出ないところ。**ERC は入らない** (下の `erc`)。 */
  readonly notices: readonly FenceError[];
  /**
   * ERC — 図のとおりに組んでも動かないところ。`style: check: off` の図では空。
   *
   * **`notices` と分けてある** (52 の docs/55)。editor の帯はこれだけを
   * 「検査 N」の釦の向こうへ畳むので、混ざっていると畳む側が文面で見分ける
   * ことになる。**図の下の帯 (`errorHtml`) と CLI は今までどおり両方を並べる。**
   */
  readonly erc: readonly FenceError[];
  /**
   * 図の下に貼る帯 (図は描けた) か、カード (読めなかった) の HTML。
   * 言うことが無ければ空文字列。**図の SVG には何も書き込まない**ので、
   * 書き出した SVG を貼ったときに報告が付いてこない。
   */
  readonly errorHtml: string;
};

/**
 * フェンスの中身 1 つを図に変換する。DOM も Node も使わない同期の純関数なので、
 * VS Code のプレビュー・CLI・サーバー側描画のどこからでも同じように呼べる。
 *
 * **Phase 6 まで。** 基板・穴・2 ピンの部品・配線を描き、ネットリストを導き、
 * ERC と当たり判定をかけ、題を付けて書き出す。3 ピン・DIP、注釈は次 (52 の docs/05)。
 */
/** 描き方の選び (既定は今までどおり)。 */
/** 切り抜いた図の刻印を、画布の右の縁からどれだけ内へ置くか (`render/view.ts` の縁の余白と同じ)。 */
const VIEW_STAMP_INSET = 14;

export type RenderOptions = LayerOption & {
  /** 掴むための層を重ねる (マップのエディタ用)。**既定では出さない**。 */
  readonly edit?: boolean;
  /**
   * フェンスが始まる行 (Markdown の中での 1 始まり)。**言うことの行番号を
   * Markdown の行に直す**ために要る。
   *
   * ここで読む行番号はフェンスの中の数え方だが、**書き手が直しに行くのは
   * Markdown の行**なので、そのままだと数え直しを強いる (実機で指摘された)。
   * `.yaml` を丸ごと 1 枚として描くときは 0 (ずらさない)。
   */
  readonly offset?: number;
  /**
   * 版の印を出すか。**`sheets:` の図の中でだけ使う** (印は最後の枚にだけ出す)。
   * 書かなければ `style: stamp:` のとおり。
   */
  readonly stamp?: boolean;
  /** `sheets:` の図の 1 枚として描いている (中でだけ使う)。`view:` を断る。 */
  readonly inSheets?: boolean;
  /**
   * 図の中の固定の字 (部品表の見出し・色の凡例・半田面の見出し) の言語。YAML の `lang:` より先。
   * 書かなければ ja。エラーとお知らせの文は言語によらず日本語。
   */
  readonly lang?: Lang;
  /**
   * 手元の部品カードの表 (52 の docs/158)。**描いている間だけ**型番の表の次に引く。
   * 書かなければ同梱の表だけ。
   */
  readonly cards?: CardTable;
};

/**
 * 掴むための層に要るものを集める。**書かれている穴**に節点を立て、
 * `points:` の名前を添える。
 */
function editLayer(
  board: Board,
  parts: readonly PartSpec[],
  wires: readonly RoutedWire[],
  points: readonly PointSpec[],
): { readonly used: ReadonlySet<string>; readonly names: ReadonlyMap<string, string> } {
  const used = new Set<string>();
  // **書かれた番地に節点を立てる。** 掴んで動かすのは書いてある綴りなので、
  // 描いた位置ではなく書いた位置に立てる (breadboard で実際に食い違った)。
  // この基板はピンを寄せないので今は同じだが、揃えておく (52 の docs/13)。
  for (const part of parts) {
    for (const hole of part.holes) {
      const address = parseAddress(hole, board);
      if (address !== null) used.add(formatAddress(address, board));
    }
  }
  for (const wire of wires) {
    used.add(formatAddress(wire.from, board));
    used.add(formatAddress(wire.to, board));
  }

  // `points:` は名前 → 番地。掴んだ番地から名前を引きたいので裏返す。
  const names = new Map<string, string>();
  for (const point of points) names.set(point.written, point.name);
  return { used, names };
}

/**
 * フェンスの中身を図に変換する。**`sheets:` を書いたフェンスは枚ごとに描いて縦に積む**
 * (52 の docs/118。`sheets:` を書かない図は今までの 1 枚の描き方のまま)。
 */
/** 機器のピンを指した字と、機器の右の縁の間 (px)。 */
const NOTE_DEVICE_GAP = 8;
/** `right` の寄せで、字が指し先から離れる量 (`render/notes.ts` の MARK_RADIUS + SIDE_GAP)。書き始めを機器の縁に合わせるのに引く。 */
const NOTE_SIDE_OFFSET = NOTE_SIDE_PAD;

export function renderPerfboard(input: string, options: RenderOptions = {}): RenderResult {
  return withCards(options.cards, () => renderAllSheets(input, options));
}

function renderAllSheets(input: string, options: RenderOptions): RenderResult {
  const source = normalizeNewlines(input);
  if (!hasSheets(source)) {
    // 枚の中でだけ使うもの (節点の座標) は外へ返さない。
    const { anchors: _anchors, look: _look, scene: _scene, ...one } = renderOneSheet(input, options);
    return one;
  }
  return renderSheets(
    source,
    options,
    (text, inner) => renderOneSheet(text, { ...inner, inSheets: true, layers: options.layers === true, ...(options.lang === undefined ? {} : { lang: options.lang }) }),
    {
      makeError: (message, line, isNotice) => attachSourceText(
        [isNotice ? notice(message, line) : fenceError(message, line)], source,
      )[0] ?? fenceError(message, line),
      banner: (errors) => renderErrorBanner(errors),
    },
    // `lang:` は枚が書かなかったときの既定として、全部の枚に渡す。
    { shared: ['lang'] },
  );
}

/**
 * 図の幾何 (fence-check が見る形。52 の docs/148)。**`sheets:` の図は枚ごとに 1 つ**。
 * 描くのと同じ道を通して組むので、描画を直せば検査も一緒に動く。
 */
export function scenesOfPerfboard(input: string, options: { readonly cards?: CardTable } = {}): readonly Scene[] {
  return withCards(options.cards, () => scenesOf(input));
}

/** 基板に載った部品 1 つ。`pins` は番号の順。 */
export type PerfPart = {
  readonly id: string;
  readonly type: string;
  readonly pins: readonly { readonly name: string; readonly hole: string }[];
};

/** 載せた部品の一覧 (描き方を助言する側が見る)。`sheets:` の図は全部の枚を続けて返す。 */
export function partsOfPerfboard(input: string, options: { readonly cards?: CardTable } = {}): readonly PerfPart[] {
  return withCards(options.cards, () => {
    const source = normalizeNewlines(input);
    const texts = hasSheets(source) ? splitSheets(source, { shared: ['lang'] }).sheets.map(({ text }) => text) : [source];
    return texts.flatMap((text) => {
      const { doc } = parseFence(text);
      return placeParts(doc.parts, doc.board).parts
        .map((part) => ({
          id: part.id,
          type: part.type,
          pins: membersOf([part]).map(({ ref }, index) => ({
            name: ref.slice(part.id.length + 1), hole: formatAddress(part.pins[index]!.address, doc.board),
          })),
        }));
    });
  });
}

/** 図 1 枚の置き方。番地は綴りではなく**行と列の番号** (1 から) で持つ。 */
export type PerfWiring = {
  readonly cols: number;
  readonly rows: number;
  readonly parts: readonly {
    readonly id: string;
    readonly type: string;
    readonly pins: readonly { readonly name: string; readonly hole: string; readonly row: number; readonly col: number }[];
  }[];
  /** 基板の外の機器のピンと、線の入る穴。`line` は書かれた行 (1 から)。 */
  readonly feeds: readonly { readonly ref: string; readonly row: number; readonly col: number; readonly line: number | null }[];
  readonly devices: readonly { readonly id: string; readonly pins: readonly string[] }[];
  readonly spell: (row: number, col: number) => string;
};

/** 部品の置き場と、機器の線の入る穴。`sheets:` の図は null。 */
export function wiringOfPerfboard(input: string, options: { readonly cards?: CardTable } = {}): PerfWiring | null {
  return withCards(options.cards, () => {
    const source = normalizeNewlines(input);
    if (hasSheets(source)) return null;
    const { doc } = parseFence(source);
    const { board } = doc;
    const points = new Map(doc.points.flatMap(({ name, written }) => {
      const address = parseAddress(written, board);
      return address === null ? [] : [[name, address] as const];
    }));
    const { deviceWires } = resolveWires(doc.wires, points, board, new Map(doc.devices.map(({ id, pins }) => [id, new Set(pins)])));
    return {
      cols: board.cols,
      rows: board.rows,
      parts: placeParts(doc.parts, board).parts.map((part) => ({
        id: part.id,
        type: part.type,
        pins: membersOf([part]).map(({ ref }, index) => {
          const { address } = part.pins[index]!;
          return { name: ref.slice(part.id.length + 1), hole: formatAddress(address, board), row: address.row, col: address.col };
        }),
      })),
      feeds: deviceWires.map(({ device, pin, hole, line }) => ({ ref: `${device}.${pin}`, row: hole.row, col: hole.col, line })),
      devices: doc.devices.map(({ id, pins }) => ({ id, pins: [...pins] })),
      spell: (row, col) => formatAddress({ row, col }, board),
    };
  });
}

/** 入れ子で書いた部品 (`pins:` を持つ `dipN` `sipN`) の、穴の書かれた所。行は 1 から、`text` は穴のほかを空白にした行。 */
export function blockHolesOfPerfboard(input: string): ReadonlyMap<string, HolesLine> {
  const source = normalizeNewlines(input);
  const lines = source.split('\n');
  return new Map(parseFence(source).doc.parts.flatMap((part) => {
    const at = part.block === true ? holesLineOf(lines, part) : null;
    return at === null ? [] : [[part.id, at] as const];
  }));
}

function scenesOf(input: string): readonly Scene[] {
  const source = normalizeNewlines(input);
  if (!hasSheets(source)) return [renderOneSheet(source, { stamp: false }).scene];
  return splitSheets(source, { shared: ['lang'] }).sheets
    .map((sheet) => ({ ...renderOneSheet(sheet.text, { stamp: false }).scene, sheet: sheet.name }));
}

function renderOneSheet(input: string, options: RenderOptions): RenderResult & SheetExtras & { readonly scene: Scene } {
  // 外から来た字は、読む前に改行を揃える。行数は変わらないので行番号はそのまま。
  const source = normalizeNewlines(input);
  const parsed = parseFence(source);

  const { board, title } = parsed.doc;
  // YAML の `lang:` の誤りは読むときに言ってあるので、ここで言うのは `options.lang` の誤りだけ。
  const language = resolveLang(options.lang, parsed.doc.lang);
  const { lang } = language;
  const style = resolveStyle(parsed.doc.style);
  const THEME = style.theme;
  // 基板・ランド・スロットの色は**基板の性質**。基板の側を描くものにだけ渡す
  // (題や書き出しは紙の上の字なので、基板の色に引きずられない)。
  const PLATE = themeForBoard(parsed.doc.board, THEME);
  const { devices } = parsed.doc;

  // 書き出し (`- source`) は基板の上に置かないので、帯の分だけ画布を伸ばす。
  // **図を組む前に測る** — 帯の大きさが決まらないと基板の置き場所も決まらない。
  // **掴んで動かすときは書き出しを出さない** (52 の docs/45)。あれは公開する
  // 図に「元の字」を添えるためのもので、editor では字は隣の欄に出ている。
  // 二重になるうえ、基板より高い帯が付いて図そのものが小さくなる。
  const sourceNotes = options.edit === true
    ? []
    : parsed.doc.notes.filter((note) => note.kind === 'source');
  const listing = sourceNotes.length > 0 ? sourceListing(source) : [];
  // 部品表も基板の外に出すので、**図を組む前に測る** (書き出しと同じ理由)。
  // 基板に載せる前の部品から作る — 載せられなかった部品も、揃えるものには変わりない。
  const listNotes = parsed.doc.notes.filter((note) => note.kind === 'parts');
  const listed = listNotes.length > 0 ? partsListing(
    parsed.doc.parts, devices, boardRow(board, parsed.doc.boardName, lang), lang, cableRows(parsed.doc.cables, parsed.doc.parts, devices),
  ) : [];
  // **白黒の図では色を網と線の型に移す** (`render/hatch.ts`)。移した先が何色かは
  // 図の中では言えないので、使った色の凡例を基板のすぐ下に出す。
  // 色つきのテーマでは見たままなので、帯そのものを出さない。
  const painted = THEME.hatch === true ? legendColors(paintedColors(parsed.doc)) : [];
  // 部品を基板に載せるのに画布は要らない (番地だけで決まる)。張り出しを測るので先に載せる。
  const placement = placeParts(parsed.doc.parts, board);
  // 注釈は回路の一員ではないので、読めなくても図は出る。
  // **寸法を組む前に解決する** — 基板の外に書いた注釈のぶんも場所を空けるので。
  const noteErrors: FenceError[] = [];
  const notes: ResolvedNote[] = [];
  // **基板の外の機器のピン** (`PROBE.TX`) を指した注釈。機器を帯に並べたあとで点を決める。
  const pinNotes: { readonly note: (typeof parsed.doc.notes)[number]; readonly device: string; readonly pin: string }[] = [];
  for (const note of parsed.doc.notes) {
    // 書き出しと部品表は基板の外に出すので、指し先の番地を持たない。帯は別に描く。
    if (note.kind === 'source' || note.kind === 'parts') continue;
    const pinRef = /^([\w-]+)\.(\S+)$/.exec(note.from ?? '');
    if (pinRef !== null && note.to === null && devices.some((device) => device.id === pinRef[1])) {
      pinNotes.push({ note, device: pinRef[1] ?? '', pin: pinRef[2] ?? '' });
      continue;
    }
    const from = parseAddress(note.from ?? '', board);
    const to = note.to === null ? null : parseAddress(note.to, board);
    // 見るのは書かれた番地だけ (`to` を書かない印では `from` 1 つ)。
    const written = note.to === null ? [from] : [from, to];
    const offBoard = written.some((address) => address === null || offBoardReason(board, address) !== null);
    if (from === null || offBoard) {
      noteErrors.push(fenceError(
        `注釈の番地を基板に置けません: ${safeToken(note.to === null ? note.from ?? '' : `${note.from} ${note.to}`)}`,
        note.line,
      ));
      continue;
    }
    notes.push({ kind: note.kind, turn: note.turn, look: note.look, from, to, color: note.color, text: note.text, line: note.line });
  }

  // 番地で置いた機器と USB コネクタのはみ出しを**先に測る**。基板の寸法だけで
  // 組むと、上は題に、下は書き出しや半田面に重なる。
  const bare = createLayout(board, { title: title !== null });
  // 記号の欄に置く部品の絵。**基板と同じ描き方・同じ大きさ** (breadboard の部品表と同じ。52 の docs/152)。
  // 位置は絵の外形で寄せるので、題の有無だけで組んだ layout で足りる。
  const listIcons = listNotes.length > 0 ? partsIcons(placement.parts, bare, PLATE) : new Map();
  const devicesJut = deviceOverhang(devices, bare, board);
  // 1 列のヘッダに載ったモジュール (キットの基板とジャック) は左右にも張り出す。
  const connectorsJut = connectorOverhang(placement.parts, bare);
  // USB ケーブルも基板の縁の外へ出る (マイコンボードの口から)。モジュールと同じく上下左右に測る。
  const cablesJut = cableOverhang(planCables(parsed.doc.cables, placement.parts, devices, null, bare, null), bare);
  const modulesJut = (() => {
    const modules = moduleOverhang(placement.parts, bare);
    return {
      above: Math.max(modules.above, cablesJut.above), below: Math.max(modules.below, cablesJut.below),
      left: Math.max(modules.left, cablesJut.left), right: Math.max(modules.right, cablesJut.right),
    };
  })();
  // 機器の口 (Debug Probe) から帯の外へ出るケーブルのぶん、画布の上下を空ける。
  const cableRoom = cableMargins(parsed.doc.cables, devices);
  const partsJut = {
    above: Math.max(connectorsJut.above, modulesJut.above),
    below: Math.max(connectorsJut.below, modulesJut.below),
  };
  // 注釈も同じ。**基板の外の番地に書いた字は、測らないと題に重なるか画布の外で切れる。**
  const notesJut = noteOverhang(notes, bare, PLATE, style.labels.sides.includes('bottom'));
  const overhang = {
    above: Math.max(devicesJut.above, partsJut.above, notesJut.above),
    below: Math.max(devicesJut.below, partsJut.below, notesJut.below),
  };
  // 半田面は自分の寸法を持つので、**先に測ってから**表の図に場所を空けさせる。
  // 上下の張り出しは表と同じ (裏返すのは左右だけ)。
  const back = style.back ? backSideLayout(board, style.labels, partsJut) : null;
  const layout = createLayout(board, {
    title: title !== null,
    // 帯を空けるのは、番地で置いていない機器のぶんだけ。
    deviceTop: devices.some((device) => device.where === null && device.at === 'top'),
    deviceBottom: devices.some((device) => device.where === null && device.at === 'bottom'),
    source: listing.length > 0 ? sourceBandSize(listing, THEME) : null,
    list: listed.length > 0 ? partsListSize(listed, THEME, listIcons) : null,
    legend: painted.length > 0 ? legendSize(painted, THEME, bare.board.width, lang) : null,
    ledLegend: ledLegendBandSize(placement.parts, THEME, lang),
    back: back === null ? null : { height: back.height },
    labelRight: style.labels.sides.includes('right'),
    labelBottom: style.labels.sides.includes('bottom'),
    deviceAbove: overhang.above,
    deviceBelow: overhang.below,
    partsAbove: partsJut.above,
    partsBelow: partsJut.below,
    partsLeft: modulesJut.left,
    partsRight: modulesJut.right,
    marginTop: cableRoom.top,
    marginBottom: cableRoom.bottom,
    // 姿のある機器 (Debug Probe) は実寸なので、帯をその高さまで伸ばす。
    deviceTopHeight: deviceBandHeight(devices, 'top'),
    deviceBottomHeight: deviceBandHeight(devices, 'bottom'),
  });
  const placedDevices = layoutDevices(devices, layout, board);
  // 機器のピンを指した注釈の点を決める。字は機器の右の縁の外から、ピンの足の先の高さに書く (ピンへ入る線に重ねない)。
  for (const { note, device, pin } of pinNotes) {
    if (note.kind === 'source' || note.kind === 'parts') continue;
    const placedDevice = placedDevices.placed.find((one) => one.device.id === device);
    const at = placedDevice?.pins.get(pin);
    if (placedDevice === undefined || at === undefined) {
      noteErrors.push(fenceError(`注釈の指し先 ${safeToken(note.from ?? '')}: ${safeToken(device)} にそのピンはありません`, note.line));
      continue;
    }
    // 字は右へ伸ばす (`right` の寄せ) — 寄せを書かなければそうする。書き始めは機器の右の縁の外。
    const look = { ...note.look, side: note.look.side ?? 'right' as const };
    const textAt = { x: placedDevice.box.x + placedDevice.box.width + NOTE_DEVICE_GAP - NOTE_SIDE_OFFSET, y: at.y };
    notes.push({ kind: note.kind, turn: note.turn, look, from: null, to: null, at, textAt, color: note.color, text: note.text, line: note.line });
  }
  const cableErrors: FenceError[] = [];
  const cables = planCables(parsed.doc.cables, placement.parts, devices, placedDevices.placed, layout, cableErrors);
  const devicePins = new Map(devices.map((device) => [device.id, new Set(device.pins)]));

  const pointErrors: FenceError[] = [];
  const points = new Map<string, Address>();
  const named: [Address, string][] = [];
  for (const { name, written, line } of parsed.doc.points) {
    const address = parseAddress(written, board);
    // **節点も穴に立てる。** 交点の間 (`b5c3`) を書けるのは注釈だけ。
    const reason = address === null
      ? `穴の番地として読めません: ${safeToken(written)}`
      : !isCrossing(address)
        ? `穴の間には立てられません: ${safeToken(written)} (交点の間を書けるのは注釈だけです)`
        : offBoardReason(board, address);
    if (address === null || reason !== null) {
      pointErrors.push(fenceError(reason ?? '', line, written));
      continue;
    }
    points.set(name, address);
    named.push([address, name]);
  }

  // **同じ書き出しを 2 枚重ねない。** 2 つ目を書いた人には、消えたのではなく
  // 1 つしか描かないことを言う (黙って捨てると、色を書き直したつもりが効かない)。
  for (const extra of sourceNotes.slice(1)) {
    noteErrors.push(notice('書き出し (source) は 1 つだけ描きます (後のものは描いていません)', extra.line));
  }
  for (const extra of listNotes.slice(1)) {
    noteErrors.push(notice('部品表 (parts) は 1 つだけ描きます (後のものは描いていません)', extra.line));
  }

  const resolvedWiring = resolveWires(parsed.doc.wires, points, board, devicePins, placement.parts);
  // 色を書かない機器の線は、表の色 (Debug Probe の付属のケーブルの色。52 の docs/157)。
  const models = new Map(devices.map((device) => [device.id, device.model ?? null]));
  const wiring = {
    ...resolvedWiring,
    deviceWires: resolvedWiring.deviceWires.map((wire) => (wire.color !== null ? wire : {
      ...wire, color: deviceWireColor(models.get(wire.device) ?? null, wire.pin),
    })),
  };
  const netlist = netlistOf(placement.parts, wiring.wires, named, devices, wiring.deviceLinks);

  // 意図したつながり (`nets:`) との違い。ERC と同じく、読めなかった所があるうちは見ない。
  const netErrors = [...parsed.errors, ...pointErrors, ...placement.errors, ...wiring.errors, ...cableErrors].some((error) => error.notice !== true)
    ? []
    : netProblems(source, netlist, [
      ...placement.parts.map((part) => ({
        id: part.id,
        type: part.variant === null ? part.type : `${part.type}/${part.variant}`,
        isMark: false,
        pins: part.pins.map((_, index) => {
          const ref = refOfPin(part, index);
          return { ref, names: [ref.slice(part.id.length + 1), `${index + 1}`] };
        }),
      })),
      ...devices.map((device) => ({ id: device.id, type: 'device', isMark: true, pins: device.pins.map((pin) => ({ ref: `${device.id}.${pin}`, names: [pin] })) })),
    ]).map(({ message, line }) => fenceError(message, line));

  // **読めなかったところがあるうちは ERC を掛けない。** 落ちた配線を勘定に
  // 入れないまま「つながっていません」と言うと、**書いた配線について書き忘れを
  // 指摘する**ことになる。掛けなかったことは黙らずに言う。
  const hardErrors = [...parsed.errors, ...pointErrors, ...placement.errors, ...wiring.errors, ...cableErrors]
    .filter((error) => error.notice !== true);
  // **`erc: off` は「伏せる」ではなく「見ない」。** 書いた人が外したのだから、
  // 外したことをこちらから言い足さない (`debug: off` との違いは文法の説明に書く)。
  const checking = style.check && hardErrors.length === 0;
  /**
   * ERC (つながっていないピン・跨がれた部品・ピンを指さない配線)。
   * **`notices` に混ぜず別に返す** — editor の帯はこれだけを「検査 N」の釦の
   * 向こうへ畳む (52 の docs/55)。図の下の帯と CLI は今までどおり両方を並べる。
   */
  const erc = checking
    ? checkErc({
      parts: placement.parts,
      wires: wiring.wires,
      netlist,
      namedStrips: new Set(named.map(([address]) => holeStrip(address))),
      devices,
      deviceWires: wiring.deviceWires,
      unused: parsed.doc.unused,
      shorted: parsed.doc.shorted,
      spelling: board,
    })
    : [];
  /**
   * 当たり判定 (胴の重なり)。**釦の向こうへは隠さず、帯に残す** —
   * 置いたその場で直す間違いで、作業中に当たり前に出る中間状態ではない。
   * 隠すと、重ねて置いたことに気づくのが遅れる。
   */
  const fit = checking ? checkFit(placement.parts, layout, board) : [];
  // **掛けなかったことは黙らずに言う。** 帯に残すのは、件数が 0 の理由が
  // 「問題が無い」ではなく「見ていない」だからで、釦の数字だけでは伝わらない。
  const notChecked = !style.check || hardErrors.length === 0
    ? []
    : [notice('読めなかったところがあるので ERC と当たり判定は掛けていません (直すと掛かります)', null)];

  // **画布からはみ出す部品ぶん、画布を広げる。** 端面実装のコネクタは基板の外へ
  // 張り出すので、基板の寸法だけで画布を決めると図が黙って切れる。
  // **半田付けする穴。** ピンが入った穴と、配線が来た穴のどちらも埋まる。
  // 埋めた穴と空いた穴が同じ形だと、どこを付けるのか図から読めない。
  const soldered = [
    ...placement.parts.flatMap((part) => part.pins.map((pin) => pin.address)),
    ...wiring.wires.flatMap((wire) => [wire.from, wire.to]),
    ...wiring.deviceWires.map((wire) => wire.hole),
  ];

  // 配線や注釈も基板の外を指せるので、部品の胴と一緒に見る。
  const pointsOn = (on: typeof layout) => [
    ...wiring.wires.flatMap((wire) => [on.point(wire.from), on.point(wire.to)]),
    ...notes.flatMap((note) => [note.from, note.to].flatMap((address) => (address === null ? [] : [on.point(address)]))),
  ];
  // 機器の箱も数える。**番地で置いた機器は帯の外**へ出るので、基板の寸法だけでは
  // 画布が足りない (黙って切れる)。
  const deviceCorners = placedDevices.placed.flatMap(({ box }) => [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y + box.height + 14 },
  ]);
  // **縁の SMA に覆われる行の名前**は胴の外へ出すので、画布もそこまで広げる。
  const edges = slotEdges(board);
  const rowLabelShifts = rowLabelShiftsOf(placement.parts, layout, style.labels, PLATE.metrics.textSize, {
    from: edges === 'ends' ? 0 : 1,
    to: edges === 'ends' ? board.rows + 1 : board.rows,
  });
  const front = drawnExtent(placement.parts, layout, [
    ...pointsOn(layout), ...deviceCorners, ...shiftedLabelPoints(rowLabelShifts, layout, PLATE.metrics.textSize),
  ]);
  // **半田面も数える。** 裏返すと張り出す向きが逆になるので、表だけ見て決めると
  // 裏の基板でコネクタが切れる。
  const behind = back === null || layout.backTop === null
    ? null
    : drawnExtent(placement.parts, back, pointsOn(back));
  const shifted = behind === null || layout.backTop === null ? null : {
    minX: behind.minX,
    maxX: behind.maxX,
    minY: behind.minY + layout.backTop,
    maxY: behind.maxY + layout.backTop,
  };
  const extent = front === null || shifted === null
    ? front ?? shifted
    : {
      minX: Math.min(front.minX, shifted.minX),
      maxX: Math.max(front.maxX, shifted.maxX),
      minY: Math.min(front.minY, shifted.minY),
      maxY: Math.max(front.maxY, shifted.maxY),
    };
  // 線の太さと印の丸のぶんを見込む (端がちょうど画布の縁に来ると欠ける)。
  const OVERHANG_MARGIN = 12;
  const spillLeft = extent === null ? 0 : Math.max(0, OVERHANG_MARGIN - extent.minX);
  const spillTop = extent === null ? 0 : Math.max(0, OVERHANG_MARGIN - extent.minY);
  const spillRight = extent === null ? 0 : Math.max(0, extent.maxX + OVERHANG_MARGIN - layout.width);
  const spillBottom = extent === null ? 0 : Math.max(0, extent.maxY + OVERHANG_MARGIN - layout.height);
  const spilled = spillLeft > 0 || spillTop > 0 || spillRight > 0 || spillBottom > 0;

  // **途中で交差する線は跨いで引く。** 基板の上の線も、機器へ引いた線も同じ図の
  // 中で交わるので、まとめて数える (前半が基板の上、後半が機器)。
  const devicePin = new Map(placedDevices.placed.map((one) => [one.device.id, one.pins]));
  const hops = crossingPoints([
    ...wiring.wires.map((wire) => ({
      from: layout.point(wire.from), to: layout.point(wire.to),
    })),
    ...wiring.deviceWires.map((wire) => ({
      // 帯に置けなかった機器の線は引かれないので、交差もしない。
      from: devicePin.get(wire.device)?.get(wire.pin) ?? layout.point(wire.hole),
      to: layout.point(wire.hole),
    })),
  ]);

  // 描いた名札の帯 (fence-check の幾何)。`renderParts` が置き場を決めるたびに知らせてくる。
  const captionLog: { owner: string; box: Rect }[] = [];
  // 配線は基板の上、部品の下。線が部品の胴を隠すと、何が載っているか読めなくなる。
  const mark = layerMarker(options.layers);
  const figureDrawn = mark('board', renderPlate(board, layout, PLATE)
      // スロット用の銅箔は基板の上、配線の下。**挿す穴ではない**ので、
      // 部品や線に隠れても困らない。
      + renderSlots(board, layout, PLATE))
      // 半田付けした穴。**配線と部品の前に敷く** — 線の先が半田の玉に入って
      // 見えるほうが、実物の見た目に近い。
      + mark('joint', renderJoints(soldered, layout, PLATE))
      + mark('wire', renderWires(wiring.wires, layout, PLATE, hops.slice(0, wiring.wires.length), options.edit === true)
      // 機器へつなぐ線も基板の上まで引く。**どの穴へ行くのかが図に出ないと、
      // 帯に浮いた箱と基板が結び付かない。**
      + renderDeviceWires(
        wiring.deviceWires, placedDevices.placed, layout, THEME, hops.slice(wiring.wires.length),
      ))
      + mark('part', renderDevices(placedDevices.placed, THEME, options.edit === true)
      // **名札は基板に書いた字を避ける** (番地で置いたほうが強い)。
      + renderParts(placement.parts, layout, PLATE, options.edit === true, noteBands(notes, layout, PLATE), [
        // **名札は線を避ける** (基板の上の配線と、機器へ引いた線)。
        ...wiring.wires.map((wire) => wireObstacle(layout.point(wire.from), layout.point(wire.to))),
        ...wiring.deviceWires.flatMap((wire) => {
          const from = devicePin.get(wire.device)?.get(wire.pin);
          return from === undefined ? [] : [wireObstacle(from, layout.point(wire.hole))];
        }),
      ], (owner, box) => { captionLog.push({ owner, box }); }, lang))
      // USB ケーブルは部品の上に載せる (口に挿した差し込みが基板の上に寝ている)。
      + mark('wire', renderCables(cables, THEME.metrics.textSize / 9)
      // ピンへ来る線は胴の上にも重ね、ピンの真ん中まで線を見せる (USB-C のパッドも同じ)。
      + renderLeadWires(placement.parts, wiring.wires, layout, PLATE, hops.slice(0, wiring.wires.length)))
      // 半田付けした穴を部品と配線の上にもう一度。半田面と同じく、部品面の図でも
      // どこを付けるのかが読める。**胴に覆われた穴は透明度 50%** — 胴の下に穴があると
      // 分かり、しかも胴の形は読める。
      + mark('joint', jointsOnTop(soldered, placement.parts, layout, PLATE))
      // **行と列の名前は機器とその配線より上、部品よりも上。** 基板の上に置いた
      // 機器のピンと線は名前の帯を必ず横切るので、下に敷くと行く先の列の名前が隠れる。
      // 縁から張り出す端面の SMA も同じで、部品の下に敷くと台座が `D`〜`F` を
      // 隠していた (実機の NanoVNA の冊の治具の図すべて)。コネクタのピンの番地
      // (`e1 d0 f0`) を読む手掛かりがちょうどその行なので、名前を上に出す。
      // 名前は地の色で縁取ってあるので、金物の上でも読め、コネクタの形も残る。
      // 注釈よりは下 (書いた人の印を隠さない)。
      + mark('board', renderAxisLabels(board, layout, PLATE, style.labels, rowLabelShifts))
      // 注釈は一番上。**指したものが下に隠れると印の意味が無くなる。**
      + mark('text', renderNotes(notes, layout, PLATE, options.edit === true));
  // 凡例・部品表・書き出しは基板の外の帯。図とは重ならないので、順番はどこでもよい。
  const bandsDrawn = mark('list', (layout.legendBand === null
        ? ''
        : renderLegend(painted, layout.legendBand, THEME, bare.board.width, lang))
      + (layout.ledLegendBand === null ? '' : renderLedLegend(placement.parts, layout.ledLegendBand, THEME, lang))
      + (layout.listBand === null
        ? ''
        : renderPartsList(listed, layout.listBand, THEME, listNotes[0]?.color ?? null, listIcons, lang))
      + (layout.sourceBand === null
        ? ''
        : renderSourceListing(listing, layout.sourceBand, THEME, sourceNotes[0]?.color ?? null)));
  // 図の一部だけを描く (`view:`)。切るのは絵だけで、ネットリストと検査は全体のまま。掴むための図は全体を描く。
  const viewSpec = parsed.doc.view ?? null;
  const viewErrors: FenceError[] = [];
  let view: Rect | null = null;
  if (viewSpec !== null && options.inSheets === true) {
    viewErrors.push(fenceError('view: は sheets: の図には書けません (切り抜く枚を別のフェンスに分けます)', viewSpec.line));
  } else if (viewSpec !== null && back !== null) {
    viewErrors.push(fenceError('view: は半田面を並べる図 (style: back: on) には書けません', viewSpec.line));
  } else if (viewSpec !== null && options.edit !== true) {
    const resolved = resolveView(viewSpec, { parts: placement.parts, devices: placedDevices.placed, board, layout, captions: captionLog });
    viewErrors.push(...resolved.errors);
    view = resolved.rect;
    if (view !== null) viewErrors.push(notice('view: に書いた範囲だけを描いています (ネットリストと検査は図の全体に掛けます)', viewSpec.line));
  }
  const cropped = view === null ? null : composeView(view, layout, THEME, {
    figure: figureDrawn,
    bands: bandsDrawn,
    bandRects: [layout.legendBand, layout.ledLegendBand, layout.listBand, layout.sourceBand].filter((band): band is Band => band !== null),
    title: (narrow) => renderTitle(title, narrow, THEME),
    hasTitle: title !== null,
  });
  const drawn = renderTitle(title, layout, THEME) + figureDrawn + bandsDrawn
      // 半田面は基板のすぐ下。裏返すのは基板 (列の並び) だけで、字はそのまま。
      + (back === null || layout.backTop === null
        ? ''
        : renderBackSide(
          board,
          back,
          { wires: wiring.wires, parts: placement.parts, soldered },
          PLATE,
          style.labels,
          layout.backTop,
          lang,
          mark,
        ))
      // 掴む層は**いちばん上**。下に敷くと、部品や配線が押しを先に取ってしまう。
      + (options.edit === true
        ? renderHits(board, layout, ...(() => {
          const layer = editLayer(board, parsed.doc.parts, wiring.wires, parsed.doc.points);
          // **編集のときは基板のすぐ外にも升を立てる。** 基板の外に置くもの
          // (機器の箱、注釈) の動かし先になる。落とせない相手 (銅箔の無い所へ
          // 引く配線) は今までどおり断るので、升があっても嘘にはならない。
          return [layer.used, layer.names, true] as const;
        })())
        : '');

  const svg = renderDocument(
    layout,
    cropped !== null
      ? cropped.body
      : spilled
        ? element('g', { transform: `translate(${num(spillLeft)} ${num(spillTop)})` }, drawn)
        : drawn,
    {
      theme: THEME,
      width: style.width,
      stamp: style.stamp && options.stamp !== false,
      // 網は基板の地の上に敷く (隙間から基板が透けると、同じ網が違う濃さに見える)。
      defs: hatchDefs(painted, THEME.palette.caption, PLATE.palette.plate),
      canvas: cropped !== null
        ? { width: cropped.width, height: cropped.height }
        : spilled
          ? { width: layout.width + spillLeft + spillRight, height: layout.height + spillTop + spillBottom }
          : null,
      ...(cropped === null ? {} : { stampRight: cropped.width - VIEW_STAMP_INSET }),
    },
  );

  // **行順に並べる。** 段ごとに集めた順のままだと、帯の打ち切り (8 件) で
  // 後ろの段の報告から先に消え、行を追って直せなくなる。
  const collected = [
    ...parsed.errors, ...pointErrors, ...placement.errors, ...unnamedDipNotices(placement.parts), ...toroidNotices(placement.parts),
    ...onboardNotices(placement.parts, [...wiring.wires.flatMap((wire) => [wire.from, wire.to]), ...wiring.deviceWires.map((wire) => wire.hole)]),
    ...wiring.errors, ...netErrors, ...cableErrors, ...noteErrors, ...viewErrors,
    ...placedDevices.notices, ...fit, ...notChecked,
    ...(language.error === null ? [] : [fenceError(language.error, null)]),
  ];
  const reported = attachSourceText(byLine([...collected, ...[...invisibleNotes(source), ...swallowedNotes(source)].map((one) => notice(one.message, one.line))]), source);
  // `expect:` で承知したお知らせに理由を付ける。当たらない承知もお知らせで言う (52 の docs/145)。
  const { errors, notices, erc: ercAt } = applyExpectations(source, {
    errors: reported.filter((error) => error.notice !== true),
    notices: reported.filter((error) => error.notice === true),
    erc: attachSourceText(byLine(erc), source),
  }, { error: fenceError, notice });
  // **帯は読めなかったものを先に。** ERC のお知らせはピン 1 本につき 1 件出るので、
  // 行順のまま並べると打ち切りで**直さないと図が出ないほうが消える**。
  //
  // `style: debug: off` で伏せられるのは**お知らせだけ**。読めなかった行は
  // この切り替えの対象ではない (伏せると「無かったこと」に化ける)。
  // **行番号は Markdown の行に直して出す。** 読むのはフェンスの中の数え方だが、
  // 書き手が直しに行くのは Markdown の行 (実機で指摘された)。
  const at = (list: readonly FenceError[]): readonly FenceError[] => shiftErrors(list, options.offset ?? 0);
  // **図の下の帯と CLI は今までどおり両方を並べる。** 分けて返るようになったのは
  // editor の帯で畳むためで、読み手への見え方を変える理由は無い。
  const shown = style.debug ? [...at(errors), ...at(withoutExpected(notices)), ...at(ercAt)] : at(errors);
  // **`points:` で名前を付けた穴**は、枚をまたぐ線 (links) の出る所 (52 の docs/118)。
  const anchors = Object.fromEntries([...points].map(([name, address]) => {
    const at = layout.point(address);
    return [name, { x: at.x + spillLeft, y: at.y + spillTop }];
  }));
  return {
    svg, netlist,
    scene: perfboardScene({
      parts: placement.parts,
      devices: placedDevices.placed,
      wires: wiring.wires,
      deviceWires: wiring.deviceWires,
      captions: captionLog,
      layout,
      spell: (address) => formatAddress(address, board),
    }),
    errors: at(errors), notices: at(notices), erc: at(ercAt),
    errorHtml: renderErrorBanner(shown),
    anchors,
    look: {
      wire: WIRE_WIDTH,
      outline: THEME.palette.canvas ?? '#ffffff',
      ink: THEME.palette.caption,
      paper: THEME.palette.canvas ?? '#ffffff',
      textSize: THEME.metrics.textSize,
      mono: THEME.hatch === true,
    },
  };
}

export { comparedPartsOfPerfboard } from './compared.ts';
export { extractPerfboardFences } from './fences.ts';
export type { FenceBlock } from './fences.ts';
export type { FenceError } from './types.ts';
export type { Net } from 'fence-kit';
export { errorText } from './render/errorText.ts';
export { STAMP_TEXT, VERSION } from './version.ts';

// **殻へ渡す口。** 掴んで動かす editor はこの 1 つを受け取って動く
// (52 の docs/19 — 拡張は 1 つ、コアは 3 つのまま)。
export { createPerfboardEditor } from './edit/fenceEditor.ts';
