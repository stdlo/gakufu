import type { Score } from '@gakufu/core'
import type { Song } from '@gakufu/song'
import { BackLink } from './BackLink.tsx'
import type { Coming, Linked } from './coming.ts'
import { useFullScreen } from './fullScreen.ts'
import { hasNotes } from './hasNotes.ts'
import { LinkedBar } from './LinkedBar.tsx'
import { isOnlyRead, ListSteps, wayBack, type ReadIn } from './ListSteps.tsx'
import { useHasKeyboard, usePointer } from './pointer.ts'
import { isPhoneSized } from './screenSizes.ts'
import { useScoreDress } from './settings.ts'
import { PIANO_FOOT, useStandsAt, usePlace } from './windowPlace.ts'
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
  if ('pages' in coming) return <OpeningPages title={title} list={list} />
  return 'song' in coming ? (
    <OpeningSong title={title} song={coming.song} linked={linked} list={list} />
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
function Sheet({ says }: { says?: string }) {
  return (
    <div className="sheet">
      {says && (
        <p className="opening-says" role="status">
          {says}
        </p>
      )}
    </div>
  )
}

type OfPiece = { title: string; list: ReadIn | undefined }
type OfLink = { linked: Linked | undefined }

function OpeningPages({ title, list }: OfPiece) {
  const isByTouch = usePointer() === 'touch'
  const isFull = useFullScreen()
  return (
    <div className="editor opening" data-full-screen={isFull || undefined}>
      <TitleBar title={title} list={list} isBare={isByTouch} />
      <Sheet says={SCORE} />
      {isByTouch && !isFull && <OpeningFoot />}
    </div>
  )
}

function OpeningScore(props: { score: Score } & OfPiece & OfLink) {
  const { title, score, linked, list } = props
  const isByTouch = usePointer() === 'touch'
  const hasKeyboard = useHasKeyboard()
  const isFull = useFullScreen()
  const isEmpty = !hasNotes(score)
  // A score in a list opens for reading, with nothing to change it with.
  const isToRead = isFull || isOnlyRead(list, isByTouch)
  const hasStatus = hasKeyboard && !isToRead
  const isWriting = isByTouch && isEmpty && !isToRead
  const isDocked = useStandsAt('piano') === 'bottom'
  return (
    <div className="editor opening" data-full-screen={isFull || undefined}>
      <TitleBar title={title} list={list} isBare={isByTouch} />
      {!isByTouch && !isToRead && (
        <div className="bar edit">
          <span className="tool" />
        </div>
      )}
      {linked && (
        <LinkedBar {...linked} id={score.id} onKeep={() => linked.content} />
      )}
      <div className="work">
        <div className="stage">
          <Sheet {...(!hasStatus && { says: SCORE })} />
        </div>
        {isWriting && isDocked && <OpeningPiano />}
      </div>
      <div className="foot">
        {isByTouch && !isFull && (
          <div
            className="under-score"
            data-over-page={!(isWriting && isDocked) || undefined}
          >
            {isWriting ? (
              <div className="writing">
                <div className="tabs" />
                <div className="cells" />
              </div>
            ) : (
              <div className="cells" />
            )}
          </div>
        )}
        {hasStatus && (
          <footer className="status" role="status">
            {SCORE}
          </footer>
        )}
      </div>
    </div>
  )
}

function OpeningSong(props: { song: Song } & OfPiece & OfLink) {
  const { title, song, linked, list } = props
  const isByTouch = usePointer() === 'touch'
  const isFull = useFullScreen()
  return (
    <div className="editor opening" data-full-screen={isFull || undefined}>
      <TitleBar title={title} list={list} isBare={isByTouch} />
      {linked && (
        <LinkedBar {...linked} id={song.id} onKeep={() => linked.content} />
      )}
      {/* The tools do nothing before the song is there to change. */}
      {!isByTouch && !isFull && (
        <div className="song-head" inert>
          <SongTools
            semitones={transposedBy(song)}
            does="nothing"
            isWaiting={false}
            onTranspose={() => undefined}
            onPlay={() => undefined}
            onScroll={() => undefined}
          />
        </div>
      )}
      <Sheet says={SONG} />
      {isByTouch && !isFull && <OpeningFoot />}
    </div>
  )
}

// The bar that a finger has at the foot, as high as it will be.
function OpeningFoot() {
  return (
    <div className="foot">
      <div className="under-score" data-over-page>
        <div className="cells" />
      </div>
    </div>
  )
}

// Where `isBare` is set the way back is a round button over the page, as a finger
// has it.
function TitleBar(props: OfPiece & { isBare?: boolean }) {
  const { title, list, isBare = false } = props
  const dress = useScoreDress()
  return (
    <header
      className="bar top"
      data-bare={isBare || undefined}
      {...(useFullScreen() && dress)}
    >
      <div className="pod where">
        <BackLink back={wayBack(list)} />
        <div className="score-name">
          <h1>{title}</h1>
        </div>
      </div>
      {list && <ListSteps list={list} />}
    </header>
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
        <span className="menu">
          <button disabled />
        </span>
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
