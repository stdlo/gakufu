// ONNX Runtime Web's WebAssembly, called where it answers at once. The
// package's own `InferenceSession` wraps the same calls in promises, which
// homr's Python could wait for only in a browser that switches stacks in
// WebAssembly, and copies every tensor out of the runtime's memory and back.

// The package has no types for its WebAssembly, and they are to be found from
// the app too, which checks this file as its own.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./onnxruntimeWeb.d.ts" />
import start, { type OrtWasm } from 'onnxruntime-web/ort-wasm-simd-threaded.mjs'

// The kinds of number homr's models take and give: ONNX's number for each,
// and its size in bytes.
const KINDS = {
  float32: { onnx: 1, bytes: 4 },
  int64: { onnx: 7, bytes: 8 },
}
type Kind = keyof typeof KINDS
type Numbers = Float32Array | BigInt64Array

export type Tensor = {
  // Where the runtime has it.
  pointer: number
  kind: Kind
  dims: number[]
  // Its numbers, in the runtime's own memory: not to be used once it is
  // freed.
  numbers: Numbers
  free: () => void
}

export type Session = {
  // Runs the model on the inputs, each under its name, and gives the outputs
  // that are named, or all of them. Whoever asked frees them.
  run: (inputs: Map<string, Tensor>, outputs?: string[]) => Tensor[]
  close: () => void
}

export type OnnxRuntime = {
  // Room for a tensor, for its numbers to be written in.
  tensor: (kind: string, dims: number[]) => Tensor
  // Opens a model of so many bytes, which `write` puts in the room it is
  // given.
  open: (
    bytes: number,
    write: (room: Uint8Array) => Promise<void>,
  ) => Promise<Session>
}

// ONNX Runtime's own numbers for what it is told.
const ALL_OPTIMIZATIONS = 99
const ONE_NODE_AT_A_TIME = 0
const ERRORS_ONLY = 3
const ON_PROCESSOR = 1

// The bytes of a pointer, and of each number beside one.
const WORD = 4

// Starts the runtime with its WebAssembly, which is at `address`. GitHub
// Pages sends no headers that would let a page share memory between threads,
// so it runs on one.
export async function startOnnxRuntime(address: string): Promise<OnnxRuntime> {
  const wasm = await start({ numThreads: 1, locateFile: () => address })
  check(wasm, wasm._OrtInit(1, ERRORS_ONLY) === 0)
  return {
    tensor: (kind, dims) => newTensor(wasm, kind, dims),
    open: (bytes, write) => openSession(wasm, bytes, write),
  }
}

function check(wasm: OrtWasm, worked: boolean): void {
  if (worked) return
  const message = withWords(wasm, 2, (at) => {
    wasm._OrtGetLastError(at, at + WORD)
    return wasm.UTF8ToString(wasm.getValue(at + WORD, '*'))
  })
  throw new Error(`ONNX Runtime: ${message}`)
}

// Lends `act` the place of so many words, for the runtime to read from or
// answer in.
function withWords<T>(wasm: OrtWasm, count: number, act: (at: number) => T): T {
  const stack = wasm.stackSave()
  try {
    return act(wasm.stackAlloc(count * WORD))
  } finally {
    wasm.stackRestore(stack)
  }
}

function writeWords(wasm: OrtWasm, at: number, words: number[]): void {
  for (const [index, word] of words.entries()) {
    wasm.setValue(at + index * WORD, word, 'i32')
  }
}

function readWords(wasm: OrtWasm, at: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) =>
    wasm.getValue(at + index * WORD, 'i32'),
  )
}

function allocate(wasm: OrtWasm, bytes: number): number {
  // An empty tensor, as the decoder's cache is at first, has a place too.
  const pointer = wasm._malloc(Math.max(bytes, 1))
  if (pointer === 0) throw new Error(`ONNX Runtime: no room for ${bytes} bytes`)
  return pointer
}

function countOf(dims: number[]): number {
  return dims.reduce((product, size) => product * size, 1)
}

function isKind(name: string): name is Kind {
  return name in KINDS
}

function numbersAt(
  wasm: OrtWasm,
  kind: Kind,
  dims: number[],
  data: number,
): Numbers {
  const { buffer } = wasm.HEAPU8
  return kind === 'int64'
    ? new BigInt64Array(buffer, data, countOf(dims))
    : new Float32Array(buffer, data, countOf(dims))
}

function newTensor(wasm: OrtWasm, kind: string, dims: number[]): Tensor {
  if (!isKind(kind)) throw new Error(`No model takes ${kind}`)
  const { onnx } = KINDS[kind]
  const bytes = countOf(dims) * KINDS[kind].bytes
  const data = allocate(wasm, bytes)
  const pointer = withWords(wasm, dims.length, (at) => {
    writeWords(wasm, at, dims)
    return wasm._OrtCreateTensor(
      onnx,
      data,
      bytes,
      at,
      dims.length,
      ON_PROCESSOR,
    )
  })
  check(wasm, pointer !== 0)
  return {
    pointer,
    kind,
    dims,
    numbers: numbersAt(wasm, kind, dims, data),
    free() {
      wasm._OrtReleaseTensor(pointer)
      wasm._free(data)
    },
  }
}

// A tensor a model gave, which the runtime made room for itself.
function givenTensor(wasm: OrtWasm, pointer: number): Tensor {
  const [onnx = 0, data = 0, dimsAt = 0, rank = 0] = withWords(
    wasm,
    4,
    (at) => {
      const code = wasm._OrtGetTensorData(
        pointer,
        at,
        at + WORD,
        at + 2 * WORD,
        at + 3 * WORD,
      )
      check(wasm, code === 0)
      return readWords(wasm, at, 4)
    },
  )
  const dims = readWords(wasm, dimsAt, rank)
  wasm._OrtFree(dimsAt)
  const kind = Object.keys(KINDS)
    .filter(isKind)
    .find((name) => KINDS[name].onnx === onnx)
  if (!kind) throw new Error(`A model gave numbers of ONNX’s kind ${onnx}`)
  return {
    pointer,
    kind,
    dims,
    numbers: numbersAt(wasm, kind, dims, data),
    free: () => wasm._OrtReleaseTensor(pointer),
  }
}

async function openSession(
  wasm: OrtWasm,
  bytes: number,
  write: (room: Uint8Array) => Promise<void>,
): Promise<Session> {
  const model = allocate(wasm, bytes)
  await write(wasm.HEAPU8.subarray(model, model + bytes))
  const options = wasm._OrtCreateSessionOptions(
    ALL_OPTIMIZATIONS,
    false,
    false,
    ONE_NODE_AT_A_TIME,
    false,
    0,
    0,
    ERRORS_ONLY,
    0,
    0,
  )
  check(wasm, options !== 0)
  const session = wasm._OrtCreateSession(model, bytes, options)
  // The session has made its own copy of what it needs.
  wasm._free(model)
  wasm._OrtReleaseSessionOptions(options)
  check(wasm, session !== 0)

  const { inputs, outputs } = namesOf(wasm, session)
  return {
    run: (given, wanted = [...outputs.keys()]) =>
      run(
        wasm,
        session,
        [...given].map(([name, tensor]) => [
          placeOf(inputs, name),
          tensor.pointer,
        ]),
        wanted.map((name) => placeOf(outputs, name)),
      ),
    close() {
      wasm._OrtReleaseSession(session)
      for (const name of [...inputs.values(), ...outputs.values()]) {
        wasm._OrtFree(name)
      }
    },
  }
}

// Where the runtime has each name of a model's inputs and outputs.
type Names = Map<string, number>

function placeOf(names: Names, name: string): number {
  const place = names.get(name)
  if (place === undefined) throw new Error(`The model has no ${name}`)
  return place
}

function namesOf(
  wasm: OrtWasm,
  session: number,
): { inputs: Names; outputs: Names } {
  return withWords(wasm, 2, (at) => {
    check(wasm, wasm._OrtGetInputOutputCount(session, at, at + WORD) === 0)
    const [inputCount = 0, outputCount = 0] = readWords(wasm, at, 2)
    const names = Array.from(
      { length: inputCount + outputCount },
      (_, index): [string, number] => {
        const code = wasm._OrtGetInputOutputMetadata(
          session,
          index,
          at,
          at + WORD,
        )
        check(wasm, code === 0)
        const [name = 0, metadata = 0] = readWords(wasm, at, 2)
        wasm._OrtFree(metadata)
        return [wasm.UTF8ToString(name), name]
      },
    )
    return {
      inputs: new Map(names.slice(0, inputCount)),
      outputs: new Map(names.slice(inputCount)),
    }
  })
}

function run(
  wasm: OrtWasm,
  session: number,
  inputs: [name: number, tensor: number][],
  outputs: number[],
): Tensor[] {
  const options = wasm._OrtCreateRunOptions(ERRORS_ONLY, 0, false, 0)
  check(wasm, options !== 0)
  try {
    return withWords(wasm, 2 * (inputs.length + outputs.length), (at) => {
      // Four lists, one after another.
      const inputsAt = at + inputs.length * WORD
      const outputNamesAt = inputsAt + inputs.length * WORD
      const outputsAt = outputNamesAt + outputs.length * WORD
      writeWords(
        wasm,
        at,
        inputs.map(([name]) => name),
      )
      writeWords(
        wasm,
        inputsAt,
        inputs.map(([, tensor]) => tensor),
      )
      writeWords(wasm, outputNamesAt, outputs)
      // The runtime makes the tensor of each output that has none.
      writeWords(
        wasm,
        outputsAt,
        outputs.map(() => 0),
      )
      const code = wasm._OrtRun(
        session,
        at,
        inputsAt,
        inputs.length,
        outputNamesAt,
        outputs.length,
        outputsAt,
        options,
      )
      check(wasm, code === 0)
      return readWords(wasm, outputsAt, outputs.length).map((pointer) =>
        givenTensor(wasm, pointer),
      )
    })
  } finally {
    wasm._OrtReleaseRunOptions(options)
  }
}
