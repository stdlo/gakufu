import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test, type TestContext } from 'node:test'
import { zipSync } from 'fflate'
import { NotFetched } from '../src/fetched.ts'
import { openModel, pageModels } from '../src/models.ts'
import { startOnnxRuntime, type Tensor } from '../src/onnxRuntime.ts'

const runtime = await startOnnxRuntime(
  createRequire(import.meta.url).resolve(
    'onnxruntime-web/ort-wasm-simd-threaded.wasm',
  ),
)

// A field of a protobuf message, which an ONNX model is one of.
function field(number: number, value: number | string | number[]): number[] {
  if (typeof value === 'number') return [number << 3, value]
  const bytes = typeof value === 'string' ? [...Buffer.from(value)] : value
  return [(number << 3) | 2, bytes.length, ...bytes]
}

// An input or an output of a model: three 32-bit floats.
function threeFloats(name: string): number[] {
  const shape = field(1, field(1, 3))
  const tensor = [...field(1, 1), ...field(2, shape)]
  return [...field(1, name), ...field(2, field(1, tensor))]
}

function node(operation: string, output: string): number[] {
  return field(1, [
    ...field(1, 'a'),
    ...field(1, 'b'),
    ...field(2, output),
    ...field(4, operation),
  ])
}

// A model that adds two inputs, `a` and `b`, and multiplies them.
const MODEL = Uint8Array.from([
  ...field(1, 8),
  ...field(7, [
    ...node('Add', 'sum'),
    ...node('Mul', 'product'),
    ...field(2, 'small'),
    ...field(11, threeFloats('a')),
    ...field(11, threeFloats('b')),
    ...field(12, threeFloats('sum')),
    ...field(12, threeFloats('product')),
  ]),
  ...field(8, field(2, 13)),
])

// Has the server answer with a file, in pieces of ten bytes.
function serve(context: TestContext, file: Uint8Array<ArrayBuffer>): void {
  const body = new ReadableStream({
    start(controller) {
      for (let at = 0; at < file.length; at += 10) {
        controller.enqueue(file.slice(at, at + 10))
      }
      controller.close()
    },
  })
  context.mock.method(globalThis, 'fetch', () =>
    Promise.resolve(new Response(body)),
  )
}

function floats(numbers: number[]): Tensor {
  const tensor = runtime.tensor('float32', [numbers.length])
  assert.ok(tensor.numbers instanceof Float32Array)
  tensor.numbers.set(numbers)
  return tensor
}

test('a model unpacked as its zip comes gives the outputs asked for, and says which model ran', async (context) => {
  const zip = zipSync({ 'small.onnx': MODEL })
  serve(context, zip)
  let come = 0
  const session = await openModel(
    runtime,
    'small.zip',
    MODEL.length,
    (count) => {
      come += count
    },
  )
  assert.equal(come, zip.length)

  const ran: string[] = []
  const models = pageModels(
    runtime,
    new Map([['small.onnx', session]]),
    (name) => ran.push(name),
  )
  const inputs = new Map([
    ['a', floats([1, 2, 3])],
    ['b', floats([4, 5, 6])],
  ])
  const opened = models.open('/models/small.onnx')
  const [product] = models.run(opened, inputs, ['product'])
  assert.deepEqual(product?.dims, [3])
  assert.deepEqual([...(product?.numbers ?? [])], [4, 10, 18])
  assert.deepEqual(
    models.run(opened, inputs).map(({ numbers }) => [...numbers]),
    [
      [5, 7, 9],
      [4, 10, 18],
    ],
  )
  assert.deepEqual(ran, ['small.onnx', 'small.onnx'])
})

test('a model whose file ends too soon is not opened', async (context) => {
  serve(context, zipSync({ 'small.onnx': MODEL }).slice(0, 80))
  await assert.rejects(
    openModel(runtime, 'small.zip', MODEL.length, () => undefined),
    new NotFetched('small.zip came in part'),
  )
})

test('a model that does not come is told from one there is no memory for', async (context) => {
  const open = (size: number) =>
    openModel(runtime, 'small.zip', size, () => undefined)
  context.mock.method(globalThis, 'fetch', () =>
    Promise.reject(new TypeError('Failed to fetch')),
  )
  await assert.rejects(open(MODEL.length), NotFetched)
  context.mock.restoreAll()
  serve(context, zipSync({ 'small.onnx': MODEL }))
  // With what is in it already, more than WebAssembly’s memory can be.
  await assert.rejects(
    open(4_290_000_000),
    (error) => error instanceof Error && !(error instanceof NotFetched),
  )
})

test('a file that is no model fails with what ONNX Runtime says of it', async (context) => {
  serve(context, zipSync({ 'small.onnx': new Uint8Array(40).fill(7) }))
  await assert.rejects(
    openModel(runtime, 'small.zip', 40, () => undefined),
    /^Error: ONNX Runtime: .*protobuf/i,
  )
})
