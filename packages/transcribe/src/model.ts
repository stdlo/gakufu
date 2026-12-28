// Basic Pitch's model on TensorFlow.js, run in WebAssembly on one thread,
// which every browser has and which gives the same numbers everywhere.

import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import { loadGraphModel } from '@tensorflow/tfjs-converter'
import {
  dispose,
  env,
  io,
  ready,
  setBackend,
  tensor,
  type Tensor,
} from '@tensorflow/tfjs-core'
import type { Hear } from './windows.ts'

export type ModelFiles = {
  // The model's description, `model.json`, as it was parsed,
  description: io.ModelJSON
  // its weights, the one file the description names,
  weights: ArrayBuffer
  // and the address of the runtime's WebAssembly file.
  runtime: string
}

// The model's names for what it gives: whether each note sounds, and
// whether it starts.
const OUTPUTS = ['Identity_1', 'Identity_2']

// Loads the model. Every browser that can show the app runs WebAssembly
// with SIMD, so that is the one runtime file there is; threads would need
// headers that a plain file server doesn't send. The runtime wants an
// address for each of its builds all the same, and is given the one.
export async function loadModel(files: ModelFiles): Promise<Hear> {
  env().set('WASM_HAS_SIMD_SUPPORT', true)
  env().set('WASM_HAS_MULTITHREAD_SUPPORT', false)
  const { description, weights, runtime } = files
  setWasmPaths({
    'tfjs-backend-wasm.wasm': runtime,
    'tfjs-backend-wasm-simd.wasm': runtime,
    'tfjs-backend-wasm-threaded-simd.wasm': runtime,
  })
  await setBackend('wasm')
  await ready()
  const model = await loadGraphModel(
    io.fromMemory({
      modelTopology: description.modelTopology,
      weightSpecs: description.weightsManifest.flatMap(
        (group) => group.weights,
      ),
      weightData: weights,
    }),
  )
  return async (window) => {
    const input = tensor(window, [1, window.length, 1])
    const outputs = model.execute(input, OUTPUTS)
    if (!Array.isArray(outputs)) throw new Error('The model gave one output')
    const [sounding, starting] = await Promise.all(
      outputs.map((output: Tensor) => output.data<'float32'>()),
    )
    dispose([input, ...outputs])
    if (!sounding || !starting) throw new Error('The model gave no output')
    return { sounding, starting }
  }
}
