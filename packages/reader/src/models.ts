// homr's models under ONNX Runtime Web, as the stand-in for Python's
// onnxruntime asks for them (`python/onnxruntime`): each is answered at
// once, which every browser's WebAssembly can wait for.

import { Unzip, UnzipPassThrough } from 'fflate'
import { fetchedInPieces, NotFetched } from './fetched.ts'
import type { OnnxRuntime, Session, Tensor } from './onnxRuntime.ts'

export type PageModels = {
  tensor: (kind: string, dims: number[]) => Tensor
  open: (path: string) => Session
  run: (
    session: Session,
    inputs: Map<string, Tensor>,
    outputs?: string[],
  ) => Tensor[]
}

// Opens the model whose zip is at `address`. It is unpacked as it comes,
// into the runtime's own memory: neither the zip nor the model is ever held
// whole beside it. `onBytes` is told of each piece that comes.
export function openModel(
  runtime: OnnxRuntime,
  address: string,
  unzipped: number,
  onBytes: (count: number) => void,
): Promise<Session> {
  return runtime.open(unzipped, async (room) => {
    const inflating = new DecompressionStream('deflate-raw')
    let filled = 0
    const filling = inflating.readable.pipeTo(
      new WritableStream({
        write(piece) {
          room.set(piece, filled)
          filled += piece.length
          // Its memory is given back now, not when the browser next tidies up,
          // or the pieces take as much again as the model.
          piece.buffer.transfer(0)
        },
      }),
    )
    const packed = inflating.writable.getWriter()
    // What fails in the unpacking is told of by the filling.
    const ignore = () => undefined
    filling.catch(ignore)
    let isWhole = false
    const unzip = new Unzip((file) => {
      file.ondata = (error, piece, isLast) => {
        if (error) throw error
        packed.write(piece).catch(ignore)
        if (!isLast) return
        isWhole = true
        packed.close().catch(ignore)
      }
      file.start()
    })
    // The browser unpacks the file, and only the zip around it is read here.
    unzip.register(StillPacked)
    await fetchedInPieces(address, async (piece) => {
      onBytes(piece.length)
      unzip.push(piece)
      await packed.ready
    })
    if (!isWhole) throw new NotFetched(`${address} came in part`)
    await filling
    if (filled !== unzipped) {
      throw new NotFetched(`${address} is not the size it was published at`)
    }
  })
}

// Hands on a file of a zip as it is packed.
class StillPacked extends UnzipPassThrough {
  static override compression = 8
}

// `opened` has each model that is open by its name. `onRun` is told the name
// of a model each time it has run.
export function pageModels(
  runtime: OnnxRuntime,
  opened: Map<string, Session>,
  onRun: (name: string) => void,
): PageModels {
  const names = new Map<Session, string>()
  return {
    tensor: runtime.tensor,
    open(path) {
      const name = path.slice(path.lastIndexOf('/') + 1)
      const session = opened.get(name)
      if (!session) throw new Error(`${name} is not open`)
      names.set(session, name)
      return session
    },
    run(session, inputs, outputs) {
      const given = session.run(inputs, outputs)
      onRun(names.get(session) ?? '')
      return given
    },
  }
}
