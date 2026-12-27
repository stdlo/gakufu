import { odeToJoy } from '@gakufu/core'
import { loadFonts, ScoreView } from '@gakufu/render'

const root = document.getElementById('root')
if (!root) throw new Error('The page has no root element')
root.style.width = '1000px'
await loadFonts()
const view = new ScoreView(root)
const params = new URLSearchParams(location.search)
const {
  guitarStudy,
  setLyric,
  setChordSymbol,
  setDynamic,
  setMeasureMeta,
  toggleSlur,
  writeEvents,
  transposeScore,
} = await import('@gakufu/core')
let score = params.get('s') === 'guitar' ? guitarStudy() : odeToJoy()
if (params.get('s') === 'rich') {
  const at = (measure: number, event: number) => ({
    part: 0,
    staff: 0,
    measure,
    voice: 0,
    event,
  })
  const words = ['Joy-', 'ful,', 'joy-', 'ful,', 'we', 'a-', 'dore', 'thee']
  words.forEach((word, i) => {
    score = setLyric(score, at(Math.floor(i / 4), i % 4), 1, word)
  })
  score = setLyric(score, at(0, 0), 2, 'All')
  score = setChordSymbol(score, at(0, 0), 'C')
  score = setChordSymbol(score, at(1, 0), 'G7/B')
  score = setChordSymbol(score, at(2, 0), 'Bbmaj7')
  score = setDynamic(score, at(0, 0), 'mf')
  score = toggleSlur(score, at(2, 0), at(2, 3))
  score = setMeasureMeta(score, 3, { repeatEnd: true, ending: [1] })
  score = setMeasureMeta(score, 4, { ending: [2] })
  score = setMeasureMeta(score, 0, { repeatStart: true })
  const triplet = {
    base: 'eighth' as const,
    dots: 0 as const,
    tuplet: { actual: 3, normal: 2 },
  }
  const c5 = { step: 'C' as const, alter: 0 as const, octave: 5 }
  score = writeEvents(
    score,
    { part: 0, staff: 0, measure: 5, voice: 0, tick: 0 },
    [
      { duration: triplet, notes: [c5] },
      { duration: triplet, notes: [c5] },
      { duration: triplet, notes: [c5] },
      { duration: { base: 'half', dots: 1 }, notes: [{ ...c5, alter: 1 }] },
    ],
  ).score
  score = writeEvents(
    score,
    { part: 0, staff: 0, measure: 6, voice: 1, tick: 0 },
    [
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'A', alter: 0, octave: 3 }],
      },
      {
        duration: { base: 'half', dots: 0 },
        notes: [{ step: 'G', alter: 0, octave: 3 }],
      },
    ],
  ).score
  score = transposeScore(score, { steps: 1, semitones: 2 })
}
view.update(score, 1000, Number(params.get('scale') ?? 1))
Object.assign(window, { view, score })
