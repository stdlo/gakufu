import { buttonWord, commandById, isOffered, whereOf } from './lookup.ts'
import { setEditing } from './modes.ts'
import { update, useEditor } from './store.ts'
import { CommandTool, type Run } from './Tool.tsx'

// The command that would have worked, as a button beside what was said: on
// the status line, and in a menu that stays open over the line. It is named
// by all the command does, so that it has no name a button of a bar has. While
// viewing, one that changes the score turns editing on first.
export function Offer(props: { run: Run }) {
  const offer = useEditor((editor) =>
    editor.notice ? editor.offer : undefined,
  )
  const needsEditing = useEditor(
    (editor) =>
      offer !== undefined &&
      editor.mode.name === 'view' &&
      !isOffered(commandById(offer), whereOf(editor)),
  )
  if (!offer) return null
  const offered = commandById(offer)
  return (
    <span className="offer">
      <CommandTool
        command={offered}
        run={(command) => {
          if (needsEditing) update((editor) => setEditing(editor, true))
          props.run(command)
        }}
        {...(needsEditing && { goesTo: 'normal' })}
        text={buttonWord(offered)}
        label={offered.title}
      />
    </span>
  )
}
