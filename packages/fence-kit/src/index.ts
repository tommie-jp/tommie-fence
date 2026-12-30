/**
 * fence-kit — 3 つのフェンス (circuit / breadboard / perfboard) で
 * 重複している部分の置き場。
 *
 * ここに置くのは**フェンスの言語に依らないもの**だけ。先回りして共通化せず、
 * 実際に重複してから引き上げる (リポジトリ直下の CLAUDE.md)。
 *
 * **この入口はビルド工程を通らない。** `exports` が `src/index.ts` を直に指し、
 * 使う側の esbuild が束ねる。**external にしない** — `.vsix` を詰めるときパッケージを
 * 単体で install するので、npm 上に無い fence-kit は解決できない
 * (理由は直下の CLAUDE.md の約束 3)。dist を持つのは VS Code の外の宿主へ
 * 配る 2 つ (`fence-kit/shell` と `fence-kit/map.web.js`) だけ (52 の docs/59)。
 */
export { normalizeNewlines } from './newlines.ts';
export { dropComment } from './comment.ts';
export { invisibleCharName, invisibleNotes } from './invisible.ts';
export type { InvisibleNote } from './invisible.ts';
export { swallowedNotes } from './swallowed.ts';
export type { SwallowedNote } from './swallowed.ts';
export { bentWireOnBoard, boardSpellingFor, schematicAddressOnBoard, schematicSpellingFor } from './otherFence.ts';
export { twoLeadEnd, twoLeadEndNames } from './polarEnds.ts';
export { netProblems } from './expectedNets.ts';
export type { NetPart, NetProblem } from './expectedNets.ts';
export { splitRange } from './range.ts';
export { sceneRectOf, sceneWireNames, shrinkRect } from './scene.ts';
export type { Scene, SceneBody, SceneCaption, SceneEndKind, SceneFence, ScenePoint, SceneRect, SceneTerminal, SceneWire } from './scene.ts';
export { applyExpectations, EXPECTED_MARK, isExpectedText, markExpected, markInfo, readExpectations, withoutExpected } from './expect.ts';
export type { ExpectKit, ExpectLists, ExpectProblem, ExpectRead, Expectation, Said } from './expect.ts';
export { SHEETS_ADVISED, SHEETS_MAX, SHEET_TOP_KEYS, hasSheets, mergeNetlists, renderSheets, splitSheets, stackSheets } from './sheets.ts';
export { linkColorOf } from './sheetLinks.ts';
export type { LinkLook, SheetPoint } from './sheetLinks.ts';
export type { SheetExtras, SheetKit, SheetOptions, SheetRenderOptions, SheetSource, SheetSplit, StackOptions } from './sheets.ts';
export { rememberRecent, rememberRecentPerCards } from './rememberRecent.ts';
export { extractFences, outputStem } from './fences.ts';
export { fenceNames, isFenceOf } from './fenceNames.ts';
export { stampText } from './stamp.ts';
export { DEFAULT_LANG, LANGS, isLang, langFromEnv, pickLang, resolveLang } from './lang.ts';
export type { Lang } from './lang.ts';
export { keptSourceLines } from './sourceListing.ts';
export type { FenceBlock } from './fences.ts';
export { escapeMarkup, element } from './markup.ts';
export { FIGURE_LAYERS, LAYER_LABELS, hideLayers, isFigureLayer, layerMarker, layersOf, liftText, plainLayer, toggleLayer } from './layers.ts';
export type { FigureLayer, LayerMark, LayerOption } from './layers.ts';
export { BOARD_HALO_OPACITY, BOARD_INK_OPACITY, BOLD_FAMILY, num, svgText, TEXT_HALO_WIDTH } from './svg.ts';
export {
  DEFAULT_TOLERANCE, HERTZ_HINT, capacitorCode, formatHertz, formatHertzShort, hertzUnit, inductorCode, isBareNumber,
  parseHertz, parsePrefixedHertz,
  parseMicrohenries, parseOhms, parsePicofarads, parseResistor, partValueProblem, resistorBandColors, resistorBands, splitValue,
} from './values.ts';
export {
  MONO_FAMILY, MONO_WIDEN, monoBandHeight, monoBaseline, monoLinesSize, monoTableLines, monoTableSize, monoText,
  monoWidth, renderMonoLines, renderMonoTable,
} from './mono.ts';
export type { MonoBand, MonoSize, MonoSpacing } from './mono.ts';
export {
  formatDegrees, formatHertzReading, formatPercent, formatPerDiv, formatSeconds, formatVolts,
  parseDegrees, parsePerDiv, parsePercent, parseSeconds, parseVolts,
} from './units.ts';
export type { Amplitude, AmplitudeKind } from './units.ts';
export { WAVE_SHAPES, linesOf, parseWave, periodOf, sampleWave } from './wave.ts';
export { WINDOW_NAMES, fft, fftArrays, kaiser, nextPowerOfTwo, windowOf } from './dsp.ts';
export type { Complex, FftDirection, WindowName } from './dsp.ts';
export type { LinesRead, SpectralLine, WaveRead, WaveShape, WaveSpec } from './wave.ts';
export {
  BAND_COLORS, LED_COLORS, WIRE_COLORS, DEFAULT_LED_COLOR, DEFAULT_WIRE_COLOR,
  bandColor, ledColor, wireColor, wireColorNames,
} from './colors.ts';
export { fit, textWidth } from './textFit.ts';
export { placeLabels, segmentCrossesBox } from './labelPlace.ts';
export type { Box, LabelRequest, Pixel, PlacedLabel } from './labelPlace.ts';
export {
  REAL_INK, SMA_SIZE, TRIMMER_CAP_HOLES, bodySize, crystalCan, drawBody, drawsOwnLeads, hasBody, smaBody, transformerCore, transformerExtent,
} from './parts/bodies.ts';
export {
  TAPPED_TRANSFORMER_PINS, TOROID_CORES, formatInductance, lookupToroid, parseToroidValue, tappedTransformerPins,
  toroidBody, toroidDiameter, toroidInductanceNh, toroidWindingNote, toroidWindingNotes,
} from './parts/toroids.ts';
export type { ToroidCore, ToroidMaterial, ToroidValue } from './parts/toroids.ts';
export type { TransformerLook } from './parts/bodies.ts';
export { boardPartNames, bundledBoardNames, lookupBoardPart, pinLabel, readPinUses } from './parts/boards.ts';
export type { PinUses } from './parts/boards.ts';
export { cardFields, readCard } from './parts/cards/read.ts';
export type { CardRead } from './parts/cards/read.ts';
export { checkPinNames } from './parts/cards/pinNames.ts';
export { buildCardTable } from './parts/cards/table.ts';
export type { CardTableNotice, PlacedCard } from './parts/cards/table.ts';
export { cardTableOf, chipRows, discreteRows, moduleRows, boardRows } from './parts/cards/convert.ts';
export { cardKicad, cardKicadRefs, cardKicadText, isKicadAbsent, withCards, withCardsUsed } from './parts/cards/scope.ts';
export type { CardKicad } from './parts/cards/scope.ts';
export { editorWithCards } from './parts/cards/editor.ts';
export type { CardSource } from './parts/cards/editor.ts';
export { EMPTY_CARD_TABLE } from './parts/cards/types.ts';
export { BUNDLED_CARDS } from './parts/cards/bundled.gen.ts';
export { bundledCardDocs, discreteDocTable, moduleDocTable, pinoutDocTable } from './parts/cards/docs.ts';
export { CARD_DOC_FIELDS } from './parts/cards/types.ts';
export { FIXTURE_CARDS, fixtureCardTable } from './parts/cards/fixture.ts';
export type {
  BoardCard, CardDocs, CardIssue, CardReader, CardSpice, CardTable, ChipCard, DiscreteCard, ModuleCard, PartCard, SlimCard,
  KicadSymbolText,
} from './parts/cards/types.ts';
export { drawNamedChip, lookupNamedChip, namedChipBox, namedChipLooks, namedChipTypes } from './parts/namedChips.ts';
export { lookupGateUnits, lookupPinout, lookupPinoutNames, lookupRole, pinoutModels, pinoutTable } from './parts/pinouts.ts';
export {
  deviceLookOf, deviceProductName, deviceRole, deviceSilk, deviceWireColor, lookupModule, moduleModels, moduleTable, resolveDeviceModel,
} from './parts/modules.ts';
export {
  DEFAULT_PART_SIZE, PLUG_STAMP, USB_STAMP, drawDeviceLook, lookPinX, lookSize, lookUsbPort, lookupPartSize, lookupUsbKind, partSizes, pxPerMmOf,
  usbKinds,
} from './parts/deviceLooks.ts';
export type { DeviceLookName, LookOptions, LookRect, PartSize, PlugKind, UsbKind, UsbPort } from './parts/deviceLooks.ts';
export {
  HDMI_CABLE_TYPE, USB_CABLE_TYPE, drawUsbCable, readHdmiCable, readUsbCable, usbCableBox, usbCableListValue, usbCableMinLength,
} from './parts/usbCable.ts';
export type { HdmiCableRead, UsbCableOptions, UsbCableRead } from './parts/usbCable.ts';
export { repeatedPinName, writtenPinsProblem } from './parts/writtenPins.ts';
export type { DeviceModelPins, ModuleRow } from './parts/modules.ts';
export type { AdapterChip, GateUnit, IcSides, Pinout, PinoutRow } from './parts/pinouts.ts';
export { drawModuleOutline, moduleBox, moduleSide } from './parts/moduleOutline.ts';
export type { ModuleOutline, ModuleOutlineOptions } from './parts/moduleOutline.ts';
export { VERIFY_NOTES, directSotPins, discreteModels, discreteTable, lookupDiscrete } from './parts/discretes.ts';
export type { Discrete, DiscreteKind, DiscreteRow, DiscreteType } from './parts/discretes.ts';
export type { NamedChip, NamedChipPin } from './parts/namedChips.ts';
export {
  CONNECTOR_LOOKS, MIN_CONNECTOR_PINS, connectorBox, connectorFacing, connectorLooks, connectorNames, connectorPinNames, connectorStyle,
  drawConnector, hasPadFeet, lookupConnector, lookupConnectorSymbol,
} from './parts/connectors.ts';
export type { Connector, ConnectorFacing, ConnectorShape } from './parts/connectors.ts';
export { drawOnboard, onboardBounds, onboardPinNotes, onboardPins, placeOnboard, readOnboardChoice } from './parts/boardOnboard.ts';
export type { OnboardChoice, PlacedOnboard } from './parts/boardOnboard.ts';
export { readLedStates } from './parts/boardLit.ts';
export type { LedChoice, LedStates, LedWritten } from './parts/boardLit.ts';
export { RGB_NAMES } from './parts/boardRgb.ts';
export type { RgbName, RgbState } from './parts/boardRgb.ts';
export { drawLedLegend, ledLegendSize, ledLegendStates } from './parts/ledLegend.ts';
export type { LedLegendLook, LedLegendPart, LedLegendState } from './parts/ledLegend.ts';
export { boardBox, boardChip, boardHdmiPort, boardLegends, boardUsbPort, boardPadFont, boardPadNames, boardPads, chipAlongX, dipBox, dipChip, dipSocketBox, segmentFace, sipBox, sipHeader, sipLegendDepth, sipLegends } from './parts/chips.ts';
export type {
  BoardChipOptions, BoardPad, ChipBox, ChipInk, ChipPoint, DipOptions, SipLook, SipOptions,
} from './parts/chips.ts';
export type { BoardDebug, BoardOnboard, BoardPart, OnboardKind } from './parts/boards.ts';
export { PIN_NAME_GAP, pinNameInner, pinNameRow, pinNameWidth } from './parts/pinNameRow.ts';
export type { PinNameRow, PinNameRowOptions } from './parts/pinNameRow.ts';
export { drawPackage, isTo92Look, packageExtent, packageHalfWidth, packageReach, packageTurn } from './parts/packages.ts';
export {
  SMD_PX_PER_MM, adapterFor, directSotSpec, isDirectSmd, isSmdAdapter, smdLook, smdLooksOf, smdMount, smdOffsets,
  smdSpelling, smdSuggestion, smdTable, withSmdLooks,
} from './parts/smd.ts';
export type { SmdLook, SmdMount, SmdSpec } from './parts/smd.ts';
export {
  PART_PLATE_COLORS, darkenColor, isLightColor, partPlateColor, partPlateNames, plateColorRefusal, plateInk, plateLook,
  readPlateColor, splitPlateColor, takesPlateColor,
} from './parts/plateColor.ts';
export type { PlateColorRead, PlatePart } from './parts/plateColor.ts';
export { drawDipAdapter, drawDirectSot, drawSipAdapter, smdBodySize, sotGlyph, sotMountOf } from './parts/smdDraw.ts';
export type { DipAdapterOptions, DirectSotOptions, SipAdapterOptions, SotMount } from './parts/smdDraw.ts';
export { partIcon } from './parts/icon.ts';
export type { PackageShape } from './parts/packages.ts';
export type { BodyInk, BodyPart } from './parts/bodies.ts';
export { computeNets } from './nets.ts';
export type { Net, NetInput, NetMember, StripId } from './nets.ts';
export { compareNetlists, comparisonLines } from './compare.ts';
export type {
  ComparedNet, ComparedPart, CompareOptions, Comparison, NetMismatch, PartNames, PartPins, RenamedPart, ValueMismatch,
} from './compare.ts';
export type { TextOptions } from './svg.ts';
export type { Attributes } from './markup.ts';
export { chipOf } from './editor/chip.ts';
export { describeDiff, strippedIndent } from './editor/edits.ts';
export type { Connection, Edit, LineEdit, NetDiff, Rewrite, Span } from './editor/edits.ts';
export type {
  Aim, EditChanges, EditResult, FenceEditor, FenceEntry, FenceView, GridStep, NewPart, PartField, PartFields, Trial,
} from './editor/fenceEditor.ts';

/**
 * マップの殻。**フェンスの文法を知らない** — 何を掴めるかも書き換え方も
 * `FenceEditor` の向こう側にある (52 の docs/13)。
 * DOM を触る webview は `fence-kit/webview` から取る (ここには出さない)。
 */
export { createSession } from './editor/session.ts';
export { SHEET_LINE_REFUSAL, withSheets } from './editor/sheetsEditor.ts';
export type {
  Incoming, LitRange, MapView, Outgoing, Session, SessionHost, SessionOptions,
} from './editor/session.ts';
export { createHistory, sameBody } from './editor/history.ts';
export type { History, Step } from './editor/history.ts';
export type { Change, Replacement } from './editor/docEdits.ts';
export { bodyAfter, changesForFence, fenceBody } from './editor/docEdits.ts';
export { indentOn } from './editor/documentLike.ts';
export type { DocLike, EditorLike } from './editor/documentLike.ts';
export {
  FLOW_ADD_REFUSAL, FLOW_REFUSAL, RENAME_REFUSAL, REWRITE_REFUSAL, SHARED_LINE_REFUSAL, afterLastLine, appendUnderKey, emptiedUnder, applyEdits, applyLineEdits, applyRewrite, dropLines, indentOf,
  blockEndOf, insertLines, isFlowKey, isKeyLine, keyLineOf, keysUnder, wireEndToken,
} from './editor/lines.ts';
export { fenceToAppend } from './editor/newFence.ts';
export { commentAt, dressLine, keepSpacing } from './editor/dressLine.ts';
export { lineEdits } from './editor/lineEdit.ts';
export { entryOf, flowItemOn } from './editor/entry.ts';
export { sameShape } from './editor/sameShape.ts';
export type { Entry } from './editor/entry.ts';
export type { NewFence } from './editor/newFence.ts';
export { leadOffsets, leadSpan, needsRoom, orientInserted } from './editor/place.ts';
export type { OrientResult, Rewritten } from './editor/place.ts';
export { slideBy, slideInto } from './editor/slide.ts';
export { checkFenceEditor, paletteTwoEnds, paletteTypes } from './editor/contract.ts';
export type { ContractFixture } from './editor/contract.ts';
export { renderIssues } from './editor/issues.ts';
export type { IssueRow } from './editor/issues.ts';
export { COLOR_LIST_ID, TYPE_LIST_ID, makeNonce, panelHtml, renderFencePicker } from './editor/panelHtml.ts';
export type { MapViewHtml, PanelChrome, PanelHtmlOptions } from './editor/panelHtml.ts';
export {
  PARTS_HEADINGS, PARTS_HEADINGS_BY_LANG, PARTS_SYMBOL_HEADING_BY_LANG, bandColors, capacitorMark, partKind, partsMark, valueWithRole,
} from './partsListing.ts';
export type { PartsMark } from './partsListing.ts';
export { readRating, ratingWords, withRatings } from './parts/ratings.ts';
export type { PartRatings, RatingRead, RatingTag } from './parts/ratings.ts';
export { OUTSIDE_LIMITS, isOutsidePlace, outsideNotesSize, readOutsideNote, renderOutsideNotes } from './outsideNotes.ts';
export type { OutsideBand, OutsideNote, OutsidePlace, OutsideRead, OutsideSize } from './outsideNotes.ts';
export { KICAD_LIMITS, childOf, childrenOf, isList, numberAt, parseSexpr, wordAt } from './kicad/sexpr.ts';
export type { SexprResult, SList, SNode } from './kicad/sexpr.ts';
export { embedKicadSymbol } from './kicad/embed.ts';
export { KICAD_LIBRARY_LIMIT, extractKicadSymbol, kicadParentOf, scanKicadLibrary } from './kicad/library.ts';
export type { KicadExtract, KicadLibraryScan } from './kicad/library.ts';
export { kicadPinIds, kicadPinNumbers, kicadUnitId, kicadUnitLetters } from './kicad/names.ts';
export { KICAD_SYMBOL_LIMITS, inKicadUnit, isSafeKicadName, kicadNameParts, kicadPlainName, readKicadSymbol } from './kicad/symbol.ts';
export type { KicadFill, KicadGraphic, KicadNamePart, KicadPin, KicadResult, KicadSource, KicadSymbol } from './kicad/symbol.ts';
