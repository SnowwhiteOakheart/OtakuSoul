/// <reference lib="webworker" />
/**
 * The sandbox worker: loads QuickJS (WebAssembly) once and runs scripts: reply rules with
 * `runScript`, games with `runCall`. A module that aborted (out of memory) is dropped and loaded
 * anew for the next call. Endless code is stopped inside QuickJS; should that ever fail, the page
 * terminates this worker.
 */
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { runCall, runScript, type CallLimits, type CallResult, type ScriptInfo, type ScriptResult } from './runner';

export type SandboxRequest =
  | { id: number; kind?: 'transform'; code: string; text: string; info: ScriptInfo }
  | { id: number; kind: 'call'; code: string; prelude: string; entry: string; input: string; limits: CallLimits };

export type SandboxResponse = (ScriptResult | CallResult) & { id: number };

let quickjs: Promise<QuickJSWASMModule> | null = null;

self.onmessage = async (event: MessageEvent<SandboxRequest>) => {
  const request = event.data;
  let result: ScriptResult | CallResult;
  try {
    quickjs ??= newQuickJSWASMModuleFromVariant(variant);
    const module = await quickjs;
    result =
      request.kind === 'call'
        ? runCall(module, request.code, request.prelude, request.entry, request.input, request.limits)
        : runScript(module, request.code, request.text, request.info);
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e), broken: true };
  }
  if (!result.ok && result.broken) quickjs = null;
  (self as DedicatedWorkerGlobalScope).postMessage({ ...result, id: request.id } satisfies SandboxResponse);
};
