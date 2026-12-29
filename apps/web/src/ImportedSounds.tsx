import type { ImportedSound, Instrument } from '@gakufu/core'
import type { Soundfont } from '@gakufu/soundfont'
import { SoundfontError } from '@gakufu/soundfont/error'
import { useState } from 'react'
import type { KeptSoundfont } from './db.ts'
import { refuse } from './editor.ts'
import { HelpAt } from './HelpAt.tsx'
import { loadSoundfonts, NotFetched } from './lazy.ts'
import { hearSound } from './playback.ts'
import { sizeOf } from './sizeOf.ts'
import { chooseSound } from './sounds.ts'
import { SoundRow } from './SoundRow.tsx'
import { update } from './store.ts'
import { Tool, type Run } from './Tool.tsx'

// The field that a soundfont's file is chosen with, which a command opens.
export const SOUNDFONT_FILE = 'soundfont-file'

// With more sounds than this in a soundfont, there is a field to find one by.
const FEW = 12

// Does something with soundfonts, and says why when it was refused.
async function attempt(
  act: (soundfonts: typeof import('./soundfonts.ts')) => Promise<void>,
): Promise<void> {
  // What was said before is not about this.
  update((editor) => editor)
  try {
    await act(await loadSoundfonts())
  } catch (error) {
    if (error instanceof SoundfontError || error instanceof NotFetched) {
      const { message } = error
      update((editor) => refuse(editor, message))
    } else throw error
  }
}

// The sounds of one soundfont, each to be heard and chosen as the app's own
// are, with a field to find one among many.
function SoundsOf(props: {
  font: Soundfont
  chosen: ImportedSound | undefined
  instrument: Instrument
  onChoose: (sound: ImportedSound) => void
}) {
  const { font, chosen, instrument } = props
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const found = font.presets.filter(({ name }) =>
    name.toLowerCase().includes(wanted),
  )
  return (
    <>
      {font.presets.length > FEW && (
        <input
          type="search"
          aria-label="Find a sound"
          placeholder="Find a sound"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      <div className="sounds">
        {found.map((sound) => (
          <SoundRow
            key={`${sound.bank}:${sound.program}`}
            name={sound.name}
            isChosen={
              chosen?.font === sound.font &&
              chosen.bank === sound.bank &&
              chosen.program === sound.program
            }
            onChoose={() => props.onChoose(sound)}
            onHear={() => void hearSound({ sound, instrument })}
          />
        ))}
      </div>
    </>
  )
}

// The sounds of a soundfont open under all of the app's own, which can be past
// the foot of a small screen.
function bringInSight(section: HTMLElement | null): void {
  section?.scrollIntoView({ block: 'nearest' })
}

// What the user has imported: each soundfont, with its size, folded until its
// sounds are wanted, and the button that opens another. One that was just
// opened is listed with those kept in the browser, and is kept once a sound of
// it is chosen.
export function ImportedSounds(props: {
  run: Run
  chosen: ImportedSound | undefined
  instrument: Instrument
  // The soundfonts in the browser, and what reads that list anew.
  kept: KeptSoundfont[]
  list: () => Promise<void>
}) {
  const { run, chosen, instrument, kept, list } = props
  const [brought, setBrought] = useState<Soundfont>()
  const [shown, setShown] = useState<Soundfont>()
  const [isKeeping, setKeeping] = useState(false)
  const isKept = (font: Soundfont) => kept.some(({ id }) => id === font.id)

  function open(file: File): void {
    void attempt(async ({ openFile }) => {
      const font = await openFile(file)
      setBrought(font)
      setShown(font)
    })
  }

  function toggle(id: string): void {
    if (shown?.id === id) setShown(undefined)
    else void attempt(async ({ openKept }) => setShown(await openKept(id)))
  }

  function choose(font: Soundfont, sound: ImportedSound): void {
    void attempt(async ({ keep }) => {
      if (!isKept(font)) {
        setKeeping(true)
        await keep(font).finally(() => setKeeping(false))
        await list()
      }
      update((editor) => chooseSound(editor, sound))
    })
  }

  function takeOut(font: Soundfont): void {
    void attempt(async ({ remove }) => {
      await remove(font.id)
      setBrought(undefined)
      setShown(undefined)
      await list()
    })
  }

  const fonts = brought && !isKept(brought) ? [brought, ...kept] : kept
  return (
    <>
      {fonts.map(({ id, name, file }) => (
        <button
          key={id}
          type="button"
          className="soundfont"
          aria-label={`${name}, ${sizeOf(file.size)}`}
          aria-expanded={shown?.id === id}
          onClick={() => toggle(id)}
        >
          <span>{name}</span>
          <span className="detail">{sizeOf(file.size)}</span>
        </button>
      ))}
      {shown && (
        <section
          key={shown.id}
          ref={bringInSight}
          aria-label={shown.name}
          className="soundfont-sounds"
        >
          {isKept(shown) ? (
            <button type="button" onClick={() => takeOut(shown)}>
              Remove
            </button>
          ) : (
            <p className="detail" role="status">
              {isKeeping
                ? 'Keeping the file…'
                : `Choosing a sound keeps ${sizeOf(shown.file.size)} here.`}
            </p>
          )}
          <SoundsOf
            font={shown}
            chosen={chosen}
            instrument={instrument}
            onChoose={(sound) => choose(shown, sound)}
          />
        </section>
      )}
      <div className="import-sound">
        <Tool id="importSound" run={run} text="Import a sound" />
        <HelpAt topic="importedSounds" />
        <input
          id={SOUNDFONT_FILE}
          type="file"
          accept=".sf2,.sf3"
          hidden
          onChange={(event) => {
            const [file] = event.target.files ?? []
            event.target.value = ''
            if (file) open(file)
          }}
        />
      </div>
    </>
  )
}
