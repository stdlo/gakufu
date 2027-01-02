import { letGoOfCopied } from './carrying.ts'
import { refuse } from './editor.ts'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { setEditing } from './modes.ts'
import { update, useEditor } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

const CHOOSE_PLACE = 'Tap where to paste.'
const CHOOSE_FIRST = 'First tap where to paste.'

// What a finger has copied, over the foot of the page until it is pasted: what
// to do next, Paste, which waits for a place, and a way to give it up. What was
// refused is said in its place.
export function Pasting(props: { run: Run }) {
  const carried = useEditor((editor) => editor.carried)
  const notice = useEditor((editor) => editor.notice)
  if (!carried) return null
  const { says, isPlaced } = carried
  return (
    <div className="saying pasting" data-lies-over="said">
      <span role="status">
        {notice ?? (isPlaced ? says : `${says} ${CHOOSE_PLACE}`)}
      </span>
      <Tool
        id="paste"
        run={(command) => {
          if (!isPlaced) {
            update((editor) => refuse(editor, CHOOSE_FIRST))
            return
          }
          // As every button does that changes the score while it is viewed.
          update((editor) => setEditing(editor, true))
          props.run(command)
        }}
        text="Paste"
        isMain
        goesTo="normal"
        {...(!isPlaced && { idle: CHOOSE_FIRST })}
      />
      <button
        className="tool"
        aria-label="Don’t paste"
        onPointerDown={keepFocus}
        onClick={() => update(letGoOfCopied)}
      >
        <Icon name="close" />
      </button>
    </div>
  )
}
