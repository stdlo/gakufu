import type { Command } from './command.ts'
import { readLine } from './line.ts'
import { LineBox } from './LineBox.tsx'
import { useEditor } from './store.ts'

// The line that the editor's commands are typed on. The mode is not changed by
// what is done with it.
export function TypedLine(props: {
  onRun: (command: Command, answer: string) => void
  onRefused: (why: string) => void
  onClose: () => void
}) {
  const editor = useEditor((editor) => editor)
  return (
    <LineBox
      read={(text) => {
        const { says, run } = readLine(text, editor)
        return {
          says,
          run: run && (() => props.onRun(run.command, run.answer)),
        }
      }}
      onRefused={props.onRefused}
      onClose={props.onClose}
    />
  )
}
