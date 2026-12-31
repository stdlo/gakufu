import type { Score } from '@gakufu/core'
import type { Song } from '@gakufu/song'
import { BackLink } from './BackLink.tsx'
import type { Coming, Linked } from './coming.ts'
import { hasNotes } from './hasNotes.ts'
import { issuesOf } from './issues.ts'
import { LinkedBar } from './LinkedBar.tsx'
import { ListBar, wayBack, type ReadIn } from './ListBar.tsx'
import { listAddress } from './lists.ts'
import { useHasKeyboard, usePointer } from './pointer.ts'
import { PIANO_FOOT, useStandsAt, usePlace } from './windowPlace.ts'
import { isPhoneSized } from './screenSizes.ts'
import { SongTools, transposedBy } from './song/SongTools.tsx'

const SCORE = 'Opening the score.'
const SONG = 'Opening the song.'

// What stands in the place of a score, a song, or pages while they are opened:
// on a slow first visit what shows them is still to be fetched. Each bar they
// open with stands where it will be and as high as it will be, with the way
// back in its place, so that nothing moves once they are there. Before it is
// known what is coming there is no bar.
export function Opening({ coming }: { coming: Coming | undefined }) {
  if (!coming) {
    return (
      <div className="editor opening">
        <Sheet says={SCORE} />
      </div>
    )
  }
  const { title, linked, list } = coming
  if ('pages' in coming || (list && !list.isBook)) {
    return <OpeningToRead coming={coming} />
  }
  return 'song' in coming ? (
    <OpeningSong title={title} song={coming.song} linked={linked} />
  ) : (
    <OpeningScore
      title={title}
      score={coming.score}
      linked={linked}
      list={list}
    />
  )
}

// The page, empty, with what is said of it where no bar says it.
function Sheet(props: { says?: string; way?: React.ReactNode }) {
  return (
    <div className="sheet">
      {props.says && (
        <div className="opening-says">
          {props.way}
          <p role="status">{props.says}</p>
        </div>
      )}
    </div>
  )
}

// A score in a list and pages open with every bar away but the list's, so the
// way back is on the page.
function OpeningToRead({ coming }: { coming: Coming }) {
  const { title, list } = coming
  const sheet = (
    <Sheet
      says={'song' in coming ? SONG : SCORE}
      way={<BackLink back={wayBack(list)} />}
    />
  )
  const bar = list && (
    <ListBar title={title} list={list} onOpen={(to) => openBeside(list, to)} />
  )
  return (
    <div className="editor opening">
      {'score' in coming ? (
        <>
          <div className="work">
            <div className="stage">{sheet}</div>
          </div>
          <div className="foot">{bar}</div>
        </>
      ) : (
        <>
          {sheet}
          {bar}
        </>
      )}
    </div>
  )
}

function openBeside({ id, place }: ReadIn, direction: 1 | -1): void {
  const beside = direction === 1 ? place.next : place.previous
  if (beside) location.replace(listAddress(id, beside.id))
}

type OfLink = { linked: Linked | undefined }

// A score alone, or a piece of a book, which has the book's bar besides.
function OpeningScore(
  props: { title: string; score: Score; list: ReadIn | undefined } & OfLink,
) {
  const { title, score, linked, list } = props
  const isByTouch = usePointer() === 'touch'
  const hasKeyboard = useHasKeyboard()
  const isEmpty = !hasNotes(score)
  const isDocked = useStandsAt('piano') === 'bottom'
  const hasPiano = isByTouch && isEmpty && isDocked
  return (
    <div className="editor opening">
      {!isByTouch && <TitleBar title={title} />}
      {!isByTouch && (
        <div className="bar edit">
          <span className="tool" />
        </div>
      )}
      {linked && (
        <LinkedBar {...linked} id={score.id} onKeep={() => linked.content} />
      )}
      <div className="work">
        <div className="stage">
          <Sheet {...(!hasKeyboard && { says: SCORE })} />
        </div>
        {hasPiano && <OpeningPiano />}
      </div>
      <div className="foot">
        {isByTouch && (
          <div className="under-score">
            {isEmpty ? <div className="cells" /> : <TouchRow score={score} />}
          </div>
        )}
        {list && !isEmpty && (
          <ListBar
            title={title}
            list={list}
            onOpen={(to) => openBeside(list, to)}
          />
        )}
        {hasKeyboard && (
          <footer className="status" role="status">
            {SCORE}
          </footer>
        )}
      </div>
    </div>
  )
}

function OpeningSong(props: { title: string; song: Song } & OfLink) {
  const { title, song, linked } = props
  const isByTouch = usePointer() === 'touch'
  // They do nothing before the song is there to change.
  const tools = (
    <SongTools
      semitones={transposedBy(song)}
      does="nothing"
      isWaiting={false}
      onTranspose={() => undefined}
      onPlay={() => undefined}
      onScroll={() => undefined}
    />
  )
  return (
    <div className="editor opening">
      <div className="song-head">
        <TitleBar title={title} />
        {linked && (
          <LinkedBar {...linked} id={song.id} onKeep={() => linked.content} />
        )}
        {!isByTouch && <div inert>{tools}</div>}
      </div>
      <Sheet says={SONG} />
      <div className="song-foot" inert>
        {isByTouch && tools}
      </div>
    </div>
  )
}

function TitleBar({ title }: { title: string }) {
  return (
    <header className="bar top">
      <BackLink back={undefined} />
      <div className="score-name">
        <h1 title={title}>{title}</h1>
      </div>
    </header>
  )
}

// The row a finger has under a score, which has a cell more, for the way to the
// issues, where there are any.
function TouchRow({ score }: { score: Score }) {
  const cells = issuesOf(score).length > 0 ? 6 : 5
  return (
    <div
      className="cells"
      style={{ gridTemplateColumns: `repeat(${cells}, minmax(0, 1fr))` }}
    >
      <BackLink back={undefined} />
    </div>
  )
}

// The piano that a finger writes notes with, docked where it will be.
function OpeningPiano() {
  const { footHeight } = usePlace('piano')
  const isPhone = isPhoneSized(window.innerWidth, window.innerHeight)
  return (
    <div
      className="side window"
      data-name="piano"
      data-at="bottom"
      style={isPhone ? undefined : { height: footHeight ?? PIANO_FOOT }}
    >
      <header>
        <h2>Piano</h2>
        <div className="lengths">
          <span className="tool" />
        </div>
        <button className="tool window-more" disabled />
      </header>
      <div className="window-body">
        <div>
          <div className="entry-piano">
            <div />
          </div>
        </div>
      </div>
    </div>
  )
}
