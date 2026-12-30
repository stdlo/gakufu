import { commandById } from './lookup.ts'
import { useEditor } from './store.ts'
import { buttonWord, CommandTool, type Run } from './Tool.tsx'

// The command that would have worked, as a button beside what was said: on
// the status line, and in a menu that stays open over the line. It is named
// by all the command does, so that it has no name a button of a bar has.
export function Offer(props: { run: Run }) {
  const offer = useEditor((editor) =>
    editor.notice ? editor.offer : undefined,
  )
  if (!offer) return null
  const offered = commandById(offer)
  return (
    <span className="offer">
      <CommandTool
        command={offered}
        run={props.run}
        text={buttonWord(offered)}
        label={offered.title}
      />
    </span>
  )
}
