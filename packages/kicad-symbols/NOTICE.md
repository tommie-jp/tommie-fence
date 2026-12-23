# NOTICE

This package redistributes a small part of the **KiCad Symbol Libraries**.

- Source: <https://gitlab.com/kicad/libraries/kicad-symbols>
- Commit: `63659d9742145fe38f5a04081971d3ca3944c313`
- Copyright: the KiCad Libraries contributors
- License: [CC-BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/legalcode) with the KiCad library exception.
  The full text shipped with the libraries is in [LICENSE.md](LICENSE.md).

## What is included

- `symbols/**/*.kicad_sym` — **verbatim copies** (not modified in any way) of the symbols listed in
  [symbols.json](symbols.json) and of the parent symbols they extend. `SHA256SUMS` lists their checksums.
- `src/bundled.gen.ts` — the same files wrapped as string constants so that they can be bundled.
  The text of each symbol is unchanged.

Both are licensed under CC-BY-SA 4.0 (with the KiCad library exception), the same license as the original.

## What is not covered

- `scripts/`, `src/index.ts`, the tests and `symbols.json` are original work of the tommie-fence project
  and are also offered under the MIT license.
- Drawings rendered from these symbols are designs that use the library. Under the KiCad library exception
  they are not required to be licensed under CC-BY-SA 4.0.

## Updating

```bash
# kicad-symbols を symbols.json の commit で取り出して展開した場所を渡す
npm run vendor --workspace=kicad-symbols -- /path/to/kicad-symbols
npm run gen --workspace=kicad-symbols
```
