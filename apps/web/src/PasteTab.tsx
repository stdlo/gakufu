import {
  holdsChordSheet,
  holdsTab,
  isSheetLink,
  sheetFromLink,
  LinkError,
  type ChordSheetOptions,
  type ImportReport,
  type SentSheet,
} from '@gakufu/core'
import { chordTones } from '@gakufu/theory'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { BringTab } from './BringTab.tsx'
import { newId, saveScore } from './db.ts'
import { loadChordShapes, loadGuitarText } from './lazy.ts'
import { tooLongFor } from './names.ts'

// What a box says that is left for the text to fill.
const FROM_TEXT = 'From the text'

function isTextBox(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
  )
}

// Calls back with a tab or a chord sheet pasted anywhere on the page but
// into a text box.
export function usePastedTab(onTab: (text: string) => void): void {
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (isTextBox(event.target)) return
      if (!holdsTab(text) && !holdsChordSheet(text, chordTones)) return
      event.preventDefault()
      onTab(text)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  })
}

// Calls back with the sheet that the address was opened with, as a tab's page
// sends it, or with why it can't be read. The address is then the library's
// again, so that a reload does not bring the sheet back.
export function useSentSheet(
  onSheet: (sheet: SentSheet) => void,
  onProblem: (why: string) => void,
): void {
  const take = useEffectEvent(() => {
    const { hash } = location
    if (!isSheetLink(hash)) return
    history.replaceState(null, '', '#/')
    try {
      onSheet(sheetFromLink(hash))
    } catch (error) {
      if (!(error instanceof LinkError)) throw error
      onProblem(error.message)
    }
  })
  useEffect(() => {
    const listener = () => take()
    // A popover can be filled and opened only once React has finished.
    queueMicrotask(listener)
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
  }, [])
}

// A text that was pasted, with what a tab's page says of it if it came from
// one.
export type Pasted = Pick<SentSheet, 'text'> & Partial<SentSheet>

function typedIn(form: FormData, name: string): string {
  return String(form.get(name)).trim()
}

// Makes a score of a guitar tab or a chord sheet in plain text, as tab
// sites have them.
export function PasteTab(props: {
  pasted: Pasted
  onImported: (id: string, report: ImportReport) => void
}) {
  const [problem, setProblem] = useState<string>()
  const { pasted } = props
  // The names are from outside, so what is no chord's name is not shown as one.
  const shapes = (pasted.shapes ?? []).filter(({ name }) => chordTones(name))
  const title = useRef<HTMLInputElement>(null)

  // With `isStrummed`, each chord of a chord sheet is strummed in its shape.
  async function make(
    text: string,
    typed: { title: string; composer: string },
    isStrummed: boolean,
    options: Omit<ChordSheetOptions, 'shapes'>,
  ) {
    const tooLong =
      tooLongFor('title', typed.title) ?? tooLongFor('composer', typed.composer)
    setProblem(tooLong)
    if (tooLong) return
    try {
      const [importGuitarText, shapes] = await Promise.all([
        loadGuitarText(),
        isStrummed ? loadChordShapes() : undefined,
      ])
      const { score, report } = importGuitarText(text, newId(), chordTones, {
        ...options,
        shapes,
      })
      const titled = {
        ...score,
        title: typed.title || score.title,
        composer: typed.composer || score.composer,
      }
      if (!titled.title) {
        setProblem('The text gives no title. Type one above.')
        title.current?.focus()
        return
      }
      await saveScore(titled)
      props.onImported(titled.id, report)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <form
      className="form"
      // Not an action, which would empty the boxes when a tab is refused.
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const capo = typedIn(form, 'capo')
        void make(
          String(form.get('tab')),
          {
            title: typedIn(form, 'title'),
            composer: typedIn(form, 'composer'),
          },
          form.get('chords') === 'strummed',
          {
            fillsPhrases: form.get('held') === 'two',
            known: {
              capo: capo ? Number(capo) : undefined,
              tuning: typedIn(form, 'tuning'),
              key: typedIn(form, 'key'),
            },
            shownShapes: shapes,
          },
        )
      }}
    >
      <p>The rhythm will be a guess to put right.</p>
      <label className="field">
        <span>Tab or chord sheet</span>
        <textarea
          name="tab"
          rows={11}
          wrap="off"
          spellCheck={false}
          defaultValue={pasted.text}
        />
      </label>
      <BringTab />
      {shapes.length > 0 && (
        <p>
          Chord shapes from the page:{' '}
          {shapes.map(({ name, written }) => `${name} ${written}`).join(', ')}.
        </p>
      )}
      <div className="fields">
        <label className="field">
          <span>Title</span>
          <input
            name="title"
            ref={title}
            placeholder={FROM_TEXT}
            defaultValue={pasted.title}
          />
        </label>
        <label className="field">
          <span>Composer</span>
          <input
            name="composer"
            placeholder={FROM_TEXT}
            defaultValue={pasted.artist}
          />
        </label>
        <label className="field">
          <span>Tuning</span>
          <input
            name="tuning"
            placeholder={FROM_TEXT}
            defaultValue={pasted.tuning}
          />
        </label>
        <label className="field">
          <span>Capo</span>
          <input
            name="capo"
            type="number"
            min={0}
            max={12}
            placeholder={FROM_TEXT}
            defaultValue={pasted.capo || undefined}
          />
        </label>
        <label className="field">
          <span>Key</span>
          <input name="key" placeholder={FROM_TEXT} defaultValue={pasted.key} />
        </label>
      </div>
      <fieldset>
        <legend>A chord sheet’s chords</legend>
        <div className="segmented">
          <label>
            <input type="radio" name="chords" value="strummed" defaultChecked />
            <span>Strummed</span>
          </label>
          <label>
            <input type="radio" name="chords" value="names" />
            <span>Names over rests</span>
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Last of three chords lasts</legend>
        <div className="segmented">
          <label>
            <input type="radio" name="held" value="two" defaultChecked />
            <span>Two measures</span>
          </label>
          <label>
            <input type="radio" name="held" value="one" />
            <span>One, as written</span>
          </label>
        </div>
      </fieldset>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="primary">
        Make a score
      </button>
    </form>
  )
}
