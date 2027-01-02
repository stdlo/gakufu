import { chordsOf, type Line, type PlacedChord } from '@gakufu/song'
import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { markText, unitsOf, type Mark } from './lineLayout.ts'

type LineOf<Kind extends Line['kind']> = Extract<Line, { kind: Kind }>

// Draws a chord of the line, given its number among them, as something to press.
type DrawChord = (chord: PlacedChord, index: number) => ReactNode

// What a line says of itself on the page: where it stands, and whether it is
// picked.
type LineMarks = { 'data-place': string; 'data-picked': true | undefined }

type OfLine<Kind extends Line['kind']> = {
  line: LineOf<Kind>
  chord: DrawChord
  marks: LineMarks
}

function Times({ times }: { times: number | undefined }) {
  return times === undefined ? null : <small className="times"> ×{times}</small>
}

// Words with their chords over them. What stands over a word is one block with
// it, so that they go to the next line together.
function Words(props: OfLine<'words'>) {
  const { line, chord, marks } = props
  const draw = (mark: Mark) =>
    'chord' in mark ? (
      chord(mark.chord, mark.index)
    ) : (
      <span className="over">{markText(mark)}</span>
    )
  return (
    <p className="words" {...marks}>
      {unitsOf(line).map((unit, index) => (
        <Fragment key={index}>
          {index > 0 && ' '}
          {unit.length === 1 && !unit[0]?.over ? (
            unit[0]?.text
          ) : (
            <span className="unit">
              {unit.map(({ over, text }, place) => (
                <span key={place} className={over ? 'chunk' : undefined}>
                  {over && draw(over)}
                  {over ? <span className="under">{text}</span> : text}
                </span>
              ))}
            </span>
          )}
        </Fragment>
      ))}
      <Times times={line.times} />
    </p>
  )
}

// A text with chords put in at their places, or drawn over the names it has
// there.
function withChords(
  text: string,
  chords: PlacedChord[],
  chord: DrawChord,
  hasNames: boolean,
): ReactNode[] {
  let done = 0
  const pieces = chords.map((placed, index) => {
    // Two chords with nothing between them stay two.
    const between = text.slice(done, placed.at)
    const before = index > 0 && !between ? ' ' : between
    done =
      placed.at + (hasNames ? markText({ chord: placed, index }).length : 0)
    return (
      <Fragment key={placed.at + index}>
        {before}
        {chord(placed, index)}
      </Fragment>
    )
  })
  return [...pieces, text.slice(done)]
}

// How many letters the longest line of a riff has.
export function lettersAcross(riff: string): number {
  return Math.max(...riff.split('\n').map((row) => row.length))
}

// Tab in letters that are all as wide, as many as its longest line has. It is
// made smaller to fit the page, and slid to where that would be too small.
function Riff(props: OfLine<'riff'>) {
  const { line, chord, marks } = props
  const style: CSSProperties & Record<'--columns', number> = {
    '--columns': lettersAcross(line.text),
  }
  return (
    <pre className="riff" style={style} {...marks}>
      {withChords(line.text, chordsOf(line), chord, true)}
    </pre>
  )
}

export function SongLine(props: {
  line: Line
  chord: DrawChord
  marks: LineMarks
}) {
  const { line, chord, marks } = props
  switch (line.kind) {
    case 'words':
      return <Words line={line} chord={chord} marks={marks} />
    case 'chords':
      return (
        <p className="chords-alone" {...marks}>
          {withChords(line.text, line.chords, chord, false)}
          <Times times={line.times} />
        </p>
      )
    case 'riff':
      return <Riff line={line} chord={chord} marks={marks} />
    case 'remark':
      return (
        <p className="remark" {...marks}>
          {line.text}
        </p>
      )
    case 'blank':
      return <div className="blank" {...marks} />
  }
}
