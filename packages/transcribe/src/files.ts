// The addresses of the files the model is loaded from, as the app's build
// names them: each is a file of its own, fetched when it is asked for.

import runtime from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url'
import weights from '../model/group1-shard1of1.bin?url'
import description from '../model/model.json?url'

export const MODEL_ADDRESSES = { description, weights, runtime }
