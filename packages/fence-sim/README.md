# fence-sim

Runs the schematic in a `circuit` fence through ngspice and returns the numbers and a `graph` fence.

```sh
npm run build --workspace=fence-sim
node packages/fence-sim/dist/cli.cjs run packages/circuit-fence/examples/26-spice.md --figure 4
node packages/fence-sim/dist/cli.cjs run amp.md --sweep R3=2.2k,4.7k,6.8k      # a table, one row per value
node packages/fence-sim/dist/cli.cjs run amp.md --set R3=4.7k --analysis "tran 2u 20m"
```

The fence says what to run in its `spice:` section (see `packages/circuit-fence/docs/01-syntax.md`). `circuit-fence` writes
the netlist, an engine runs it, and this package reads the vectors: operating point, gain peak and −3 dB points,
transistors that are cut off (`src/core/measure/cutoff.ts`), peak / mean / RMS / THD / clipping of a waveform, or the figures of `fft` `noise` `pz` `tf` `sens` `disto` `sp`
(`src/outcomes.ts`). `--set` and `--sweep` rewrite the value in the fence itself and read it
again, so the schematic you get back and the circuit that was simulated cannot differ.

Common ICs (op-amps, 555 timers, three-terminal regulators) run on simple models written in `circuit-fence/src/core/spice/ics.ts`.
`src/ics.test.ts` checks them against the formulas and typical values in the datasheets, on every engine the machine has.

## Engines

| Engine | What runs | Notes |
| --- | --- | --- |
| `process` | the `ngspice` installed on the machine (`ngspice -b -n`) | about 3 times faster on long transients and far lighter. Not used on Windows |
| `wasm` | ngspice 47 compiled to WebAssembly ([eecircuit-engine](https://github.com/eelab-dev/EEcircuit-engine)), in a worker thread | nothing to install; about 200 MB while it runs, released after 30 s idle |

`auto` (the default) takes `process` when `ngspice` is found and `wasm` otherwise. The result always names the engine and
its version. The contract test in `src/engines/engines.test.ts` runs the same circuits through both, and
`src/agree.test.ts` compares their answers. The other tests use `wasm`; `FENCE_SIM_TEST_NGSPICE=47 npm test` runs them on the
installed `ngspice` instead, and fails when it is not that version. CI does this with 47, the version of the public server.

No SPICE text from outside reaches the engine as written: the deck is built from numbers, identifiers and the built-in models. A `.model`
passed in `models` is read into its type, keys and numbers and rebuilt (`circuit-fence/src/core/spice/givenModel.ts`). A `.subckt` is
rebuilt the same way, with every node, element and model renamed and every expression parsed (`givenSubckt.ts`, `subcktExpr.ts`). `src/models.test.ts` runs
every accepted key through the engine, because the WebAssembly build never answers when it meets an unknown one. `tran` and `fft` record only the
nodes they look at (`src/core/watch.ts`); the returned netlist does not carry that `.save` line. The number
of points and steps, the size of the result, the number of value combinations and the total time are limited in `src/core/limits.ts`.

## Third-party code

`dist/sim-worker.mjs` contains eecircuit-engine 2.2.0 (MIT, © 2024 EElab.dev) and, inside it, ngspice 47 — the modified BSD
license, © 1985–2018 Regents of the University of California and others, except for a few parts (`numparam` and KLU are LGPL-2,
the sparse solver is MIT-style; the full list is in
[COPYING](https://sourceforge.net/p/ngspice/ngspice/ci/master/tree/COPYING)). The source is at
[eelab-dev/EEcircuit-engine](https://github.com/eelab-dev/EEcircuit-engine) and [ngspice](https://sourceforge.net/projects/ngspice/).
`scripts/bundle.mjs` leaves out the foundry model files that eecircuit-engine carries (SKY130, GF180, FreePDK, PTM, ASAP7, PKP3), because a
fence cannot use them. The notices that ship with the bundle are in [THIRD_PARTY.md](THIRD_PARTY.md).
