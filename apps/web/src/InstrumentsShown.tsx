import type { Instrument } from '@gakufu/core'
import { setAlsoOn, useAlsoOn } from './alsoOn.ts'
import { INSTRUMENT_NAMES, INSTRUMENTS } from './instrument.ts'
import { ownInstruments } from './shownOn.ts'
import { useEditor } from './store.ts'
import type { WindowSetting } from './WindowMenu.tsx'

// Every choice of some instruments from a few, none first and all last.
function choicesOf(instruments: Instrument[]): Instrument[][] {
  return instruments
    .reduce<Instrument[][]>(
      (choices, one) => [...choices, ...choices.map((some) => [...some, one])],
      [[]],
    )
    .toSorted((a, b) => a.length - b.length)
}

function namesOf(instruments: Instrument[]): string {
  return instruments.length === INSTRUMENTS.length
    ? 'All three'
    : instruments.map((instrument) => INSTRUMENT_NAMES[instrument]).join(' + ')
}

// The open score's own instruments, the others, and which of those are asked for,
// which is kept with the score on this device.
function useInstruments() {
  const id = useEditor((editor) => editor.score.id)
  const own = useEditor((editor) => ownInstruments(editor.score).join())
  const alsoOn = useAlsoOn(id)
  const ownOnes = INSTRUMENTS.filter((one) => own.split(',').includes(one))
  const others = INSTRUMENTS.filter((one) => !ownOnes.includes(one))
  const asked = others.filter((one) => alsoOn.includes(one))
  return { id, ownOnes, others, asked }
}

// Each instrument that the score is not for, to be shown or not, as the menu of
// the fingering window has it.
export function useOtherInstruments(): WindowSetting[] {
  const { id, others, asked } = useInstruments()
  return others.map((one) => ({
    label: `On ${one} too`,
    icon: one,
    isOn: asked.includes(one),
    run: () =>
      setAlsoOn(
        id,
        others.filter((other) => (other === one) !== asked.includes(other)),
      ),
  }))
}

// What a chord is looked up on: the score's own instruments, and with them any
// others that are asked for. A score for all of them has nothing to choose.
export function InstrumentsShown() {
  const { id, ownOnes, others, asked } = useInstruments()
  if (others.length === 0) return null
  const choices = choicesOf(others)
  return (
    <select
      className="instruments-shown"
      aria-label="Instruments"
      title="Instruments"
      value={asked.join()}
      onChange={({ currentTarget: list }) => {
        const chosen = choices.find((choice) => choice.join() === list.value)
        setAlsoOn(id, chosen ?? [])
        // Chosen with a pointer, it gives the keys back to the score.
        if (!list.matches(':focus-visible')) list.blur()
      }}
    >
      {choices.map((choice) => (
        <option key={choice.join()} value={choice.join()}>
          {namesOf([...ownOnes, ...choice])}
        </option>
      ))}
    </select>
  )
}
