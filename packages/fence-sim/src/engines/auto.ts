import type { Engine } from '../core/types.ts';
import { processEngine, processVersion } from './process.ts';
import type { ProcessOptions } from './process.ts';
import { wasmEngine } from './wasm.ts';
import type { WasmOptions } from './wasm.ts';

export const ENGINE_CHOICES = ['auto', 'wasm', 'process'] as const;
export type EngineChoice = (typeof ENGINE_CHOICES)[number];

export const isEngineChoice = (text: string): text is EngineChoice => (ENGINE_CHOICES as readonly string[]).includes(text);

/** `auto` は、機械に ngspice があればそれ、無ければ束に入れた WebAssembly 版。 */
export async function engineOf(choice: EngineChoice, options: WasmOptions & Pick<ProcessOptions, 'memoryKb'>): Promise<Engine> {
  if (choice === 'process' || (choice === 'auto' && await processVersion() !== null)) return processEngine(options.memoryKb === undefined ? {} : { memoryKb: options.memoryKb });
  return wasmEngine(options);
}
