// ONNX Runtime Web's WebAssembly as its package gives it, with no types of
// its own: the calls of `onnxruntime-web/lib/wasm/wasm-types.ts` that
// `onnxRuntime.ts` makes. A pointer is a number, and a call that answers
// with an error code answers 0 when it worked.
declare module 'onnxruntime-web/ort-wasm-simd-threaded.mjs' {
  export type OrtWasm = {
    HEAPU8: Uint8Array
    _malloc(bytes: number): number
    _free(pointer: number): void
    stackSave(): number
    stackRestore(stack: number): void
    stackAlloc(bytes: number): number
    getValue(pointer: number, type: 'i32' | '*'): number
    setValue(pointer: number, value: number, type: 'i32' | '*'): void
    UTF8ToString(pointer: number): string

    _OrtInit(threads: number, logLevel: number): number
    _OrtGetLastError(codePointer: number, messagePointer: number): number
    _OrtCreateSessionOptions(
      graphOptimizationLevel: number,
      enableCpuMemArena: boolean,
      enableMemPattern: boolean,
      executionMode: number,
      enableProfiling: boolean,
      profileFilePrefix: number,
      logId: number,
      logSeverityLevel: number,
      logVerbosityLevel: number,
      optimizedModelFilePath: number,
    ): number
    _OrtReleaseSessionOptions(options: number): number
    _OrtCreateSession(model: number, bytes: number, options: number): number
    _OrtReleaseSession(session: number): number
    _OrtGetInputOutputCount(
      session: number,
      inputCountPointer: number,
      outputCountPointer: number,
    ): number
    _OrtGetInputOutputMetadata(
      session: number,
      index: number,
      namePointer: number,
      metadataPointer: number,
    ): number
    _OrtCreateTensor(
      type: number,
      data: number,
      bytes: number,
      dims: number,
      dimsLength: number,
      location: number,
    ): number
    _OrtGetTensorData(
      tensor: number,
      typePointer: number,
      dataPointer: number,
      dimsPointer: number,
      dimsLengthPointer: number,
    ): number
    _OrtReleaseTensor(tensor: number): number
    _OrtCreateRunOptions(
      logSeverityLevel: number,
      logVerbosityLevel: number,
      terminate: boolean,
      tag: number,
    ): number
    _OrtReleaseRunOptions(options: number): number
    _OrtRun(
      session: number,
      inputNames: number,
      inputs: number,
      inputCount: number,
      outputNames: number,
      outputCount: number,
      outputs: number,
      runOptions: number,
    ): number
    _OrtFree(pointer: number): number
  }

  export default function start(options: {
    numThreads: number
    locateFile: (file: string) => string
  }): Promise<OrtWasm>
}
