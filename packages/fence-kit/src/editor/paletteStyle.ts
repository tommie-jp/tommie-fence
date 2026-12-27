/** 部品の一覧 (パレット) の見た目。属性パネルに据えても、窓に移しても同じ箱に効く (`panelHtml.ts` の STYLE に入る)。 */
export const PALETTE_STYLE = `  .cf-chrome-palette .cf-palette { padding: 6px 0; overflow-y: auto; }
  .kc-chooser .cf-chrome-palette .cf-palette { padding: 6px 8px; }
  /* 見出しは箱の側 (据え置きなら h3、窓なら header) が出す。 */
  .cf-chrome-palette summary { display: none; }
  /* よく使うものの絵。**升目に並べる** — 幅で段の切れ目が変わると、どこに何が
     あるか覚えられない (色見本と同じ理由)。 */
  .cf-icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(40px, 1fr)); gap: 4px; margin: 0 0 6px; }
  /* パレットの絵。名前の前に置くので、行の高さに収まる大きさで。 */
  .cf-icon { flex: none; vertical-align: middle; }

  .cf-pick {
    display: flex; align-items: center; gap: 6px; width: 100%;
    padding: 2px 6px; border: 1px solid transparent; border-radius: 3px;
    background: none; color: inherit; cursor: pointer; text-align: left;
  }
  /* 絵の幅を揃える。**揃えないと名前が段ごとにずれて**、一覧として読みにくい。 */
  .cf-pick .cf-icon { flex: none; width: 46px; height: 20px; }
  .cf-pick:hover { border-color: var(--vscode-focusBorder); }
  /* いま置こうとしているもの。道具の帯と同じ「いまの状態」の印。 */
  .cf-pick.cf-chosen {
    border-color: var(--vscode-focusBorder);
    background: var(--vscode-list-hoverBackground);
  }
  /* 絵だけの升。**cf-pick の 100% を外す** — 外さないと 1 段に 1 つしか並ばない。 */
  .cf-icons .cf-pick { width: auto; padding: 2px; justify-content: center; }
  .cf-icon { width: 34px; height: 24px; }
  .cf-icon .cf-mark { font-size: 9px; }
  .cf-search {
    width: 100%; box-sizing: border-box; font: inherit; padding: 3px 6px; margin: 0 0 4px;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
  }
  .cf-types { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; }
  /* KiCad の記号の答え。名前の下に説明を小さく。 */
  .cf-symbols { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; }
  .cf-symbols .cf-pick { display: block; padding: 3px 6px; }
  .cf-symbols strong { display: block; overflow-wrap: anywhere; }
  .cf-symbols span, .cf-symbols-said { font-size: 11px; color: var(--vscode-descriptionForeground); }
  .cf-symbols-said { margin: 6px 0 2px; }
  .cf-types li .cf-pick { width: 100%; }
  .cf-types code { opacity: 0.7; font-size: 11px; }
  .cf-types li.cf-hidden { display: none; }`;
