import type { Editor } from './editor.ts'
import { update } from './store.ts'
import { keepVerseText } from './verseText.ts'

// Changes the open score or moves in it, with a lyric or chord symbol being
// typed, or the words of an open text, kept first.
export function keepingTyped(change: (editor: Editor) => Editor): void {
  const typing = document.activeElement
  if (typing instanceof HTMLElement && typing.matches('.text-entry')) {
    typing.blur()
  }
  update((editor) => change(keepVerseText(editor)))
}
