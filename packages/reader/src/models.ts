// homr's models under ONNX Runtime Web, as the stand-in for Python's
// onnxruntime asks for them (`python/onnxruntime`).

import { InferenceSession, Tensor } from 'onnxruntime-web/wasm'

export type PageModels = {
  tensor: (kind: Tensor.Type, data: Tensor.DataType, dims: number[]) => Tensor
  open: (path: string) => Promise<InferenceSession>
  run: (
    session: InferenceSession,
    feeds: InferenceSession.FeedsType,
    names?: string[],
  ) => Promise<Tensor[]>
}

// `model` gives a model's file by its name. `onRun` is told the name of
// the model each time one has run.
export function pageModels(
  model: (name: string) => Promise<Uint8Array>,
  onRun: (name: string) => void,
): PageModels {
  // homr opens some of its models afresh for every page, and each is
  // started once.
  const sessions = new Map<string, Promise<InferenceSession>>()
  const names = new Map<InferenceSession, string>()

  async function start(name: string): Promise<InferenceSession> {
    // One thread and no graphics card, which every browser has.
    const session = await InferenceSession.create(await model(name), {
      executionProviders: ['wasm'],
    })
    names.set(session, name)
    return session
  }

  return {
    tensor: (kind, data, dims) => new Tensor(kind, data, dims),
    open(path) {
      const name = path.slice(path.lastIndexOf('/') + 1)
      const session = sessions.get(name) ?? start(name)
      sessions.set(name, session)
      return session
    },
    async run(session, feeds, wanted) {
      const outputs = await session.run(feeds)
      onRun(names.get(session) ?? '')
      return (wanted ?? session.outputNames).map((name) => {
        const output = outputs[name]
        if (!output) throw new Error(`The model gave no ${name}`)
        return output
      })
    },
  }
}
