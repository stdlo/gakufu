import {
  holdsChordSheet,
  holdsTab,
  isSheetLink,
  sheetFromLink,
  LinkError,
  type ImportReport,
  type SentSheet,
} from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { chordTones } from '@gakufu/theory'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { BringTab } from './BringTab.tsx'
import { newId, saveScore } from './db.ts'
import { loadGuitarText, loadSongs } from './lazy.ts'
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

// Makes a song of words with chords, and a guitar score of a tab of strings
// alone, as tab sites have them in plain text.
export function PasteTab(props: {
  pasted: Pasted
  onImported: (id: string, report: ImportReport) => void
  onSongRead: (id: string, told: Told[]) => void
}) {
  const [problem, setProblem] = useState<string>()
  const { pasted } = props
  // The names are from outside, so what is no chord's name is not shown as one.
  const shapes = (pasted.shapes ?? []).filter(({ name }) => chordTones(name))
  const title = useRef<HTMLInputElement>(null)

  function askForTitle() {
    setProblem('The text gives no title. Type one above.')
    title.current?.focus()
  }

  async function makeScore(sheet: SentSheet, capo: number | undefined) {
    const { text, title, artist, tuning, key } = sheet
    const importGuitarText = await loadGuitarText()
    const { score, report } = importGuitarText(text, newId(), chordTones, {
      known: { capo, tuning, key },
    })
    const titled = {
      ...score,
      title: title || score.title,
      composer: artist || score.composer,
    }
    if (!titled.title) return askForTitle()
    await saveScore(titled)
    props.onImported(titled.id, report)
  }

  // The capo is given apart as well: a sheet has 0 where nothing is said of
  // it, and a 0 that was typed is none, whatever the text says.
  async function make(sheet: SentSheet, capo: number | undefined) {
    const tooLong =
      tooLongFor('title', sheet.title) ?? tooLongFor('composer', sheet.artist)
    setProblem(tooLong)
    if (tooLong) return
    try {
      const { saveSong, songOfWords } = await loadSongs()
      const read = songOfWords(sheet, newId())
      if (!read) return await makeScore(sheet, capo)
      const { song, told } = read
      if (!song.title) return askForTitle()
      await saveSong(song)
      props.onSongRead(song.id, told)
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
        const sheet = {
          text: String(form.get('tab')),
          title: typedIn(form, 'title'),
          artist: typedIn(form, 'artist'),
          capo: Number(capo),
          tuning: typedIn(form, 'tuning'),
          key: typedIn(form, 'key'),
          shapes,
          strums: pasted.strums ?? [],
        }
        void make(sheet, capo ? Number(capo) : undefined)
      }}
    >
      <p>Words with chords make a song, and strings alone a score.</p>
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
          <span>Artist or composer</span>
          <input
            name="artist"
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
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="primary">
        Make it
      </button>
    </form>
  )
}
