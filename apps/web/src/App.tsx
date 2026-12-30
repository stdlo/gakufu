import { isSharedLink, LinkError, type ImportReport } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useState } from 'react'
import { bookAt } from './book/address.ts'
import { loadPiece } from './book/books.ts'
import { CutOpener } from './book/CutOpener.tsx'
import {
  listScores,
  loadList,
  loadReport,
  loadScore,
  type KeptReport,
  type Named,
} from './db.ts'
import { keepReport } from './keepReport.ts'
import { Library } from './Library.tsx'
import { ListOpener } from './ListOpener.tsx'
import { loadEditing, loadPages, loadSongs } from './lazy.ts'
import type { ReadIn } from './ListBar.tsx'
import { listAddress, listedAt, placeOf, scoresOf } from './lists.ts'
import { Opening } from './Opening.tsx'
import { noteOpened } from './opened.ts'
import { askFirst, holdOpen, type Held } from './place.ts'
import { openLink } from './sharing.ts'
import { loadSong } from './song/songs.ts'
import type { StoredPiece, StoredSong } from './stored.ts'

type Editing = Awaited<ReturnType<typeof loadEditing>>
type Pages = Awaited<ReturnType<typeof loadPages>>
type Songs = Awaited<ReturnType<typeof loadSongs>>

const IN_LIBRARY = '#/score/'

// The address's fragment, when it names a score of the library, alone or
// read in a list, or holds one itself.
function scoreAddress(): string | undefined {
  const { hash } = location
  const isOfLibrary =
    hash.startsWith(IN_LIBRARY) || listedAt(hash)?.score !== undefined
  return isOfLibrary || isSharedLink(hash) ? hash : undefined
}

// The list whose own page the address's fragment names.
function listPage(): string | undefined {
  const listed = listedAt(location.hash)
  return listed?.score === undefined ? listed?.list : undefined
}

// A score that is open, and for one from a link what the library has that
// is like it. A score of the library that was imported has the import's
// report, and one read in a list has the list.
type Open = {
  address: string
  id: string
  report?: KeptReport
  linked?: { alreadyThere: Named | undefined }
  list?: ReadIn
}

// A score that is pages, open in the screen that shows it.
type OpenPages = {
  address: string
  stored: StoredPiece
  list?: ReadIn
  Screen: Pages['PagesScreen']
}

// A song sheet, open in the screen that shows it.
type OpenSong = {
  address: string
  id: string
  open: ReturnType<Songs['openStoredSong']>
  linked?: { alreadyThere: Named | undefined }
  list?: ReadIn
  Screen: Songs['SongScreen']
}

// The list a score is read in and the score's place there, or nothing when
// the list is gone or no longer has the score.
async function readIn(
  list: string,
  score: string,
): Promise<ReadIn | undefined> {
  const [stored, library] = await Promise.all([loadList(list), listScores()])
  const place = stored && placeOf(scoresOf(stored, library), score)
  if (!place) return undefined
  return { id: list, name: stored.name, isBook: Boolean(stored.book), place }
}

export function App() {
  const [address, setAddress] = useState(scoreAddress)
  const [list, setList] = useState(listPage)
  const [book, setBook] = useState(() => bookAt(location.hash))
  // The score that is open, and the screen that shows it.
  const [opened, setOpened] = useState<
    Open & { Screen: Editing['EditorScreen'] }
  >()
  const [openPages, setOpenPages] = useState<OpenPages>()
  const [openSong, setOpenSong] = useState<OpenSong>()
  // The title of the score that is being opened, once it is read.
  const [opening, setOpening] = useState<{ address: string; title: string }>()
  // Why the last score was not opened, which the library says.
  const [refusal, setRefusal] = useState<string>()
  // What the last import dropped or changed, shown in a bar over its score
  // until that is closed.
  const [imported, setImported] = useState<{
    id: string
    report: ImportReport
  }>()
  // What reading the last pasted sheet left out of its song or was unsure of,
  // said over the song until that is closed.
  const [readAs, setReadAs] = useState<{ id: string; told: Told[] }>()

  useEffect(() => {
    const onHash = () => {
      setAddress(scoreAddress())
      setList(listPage())
      setBook(bookAt(location.hash))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!address) return
    const closing = new AbortController()
    // Lets the score of the library that is open go, once it is held, and
    // how its last save goes, which is begun as it is closed.
    let letGo: (() => void) | undefined
    let lastSave = Promise.resolve()
    // A score is no less stored, or in its link, when the editor can't be
    // fetched: the library then says why it was not.
    const fetched = loadEditing().then(
      (editing) => ({ editing }),
      (error: unknown) => ({
        refusal: error instanceof Error ? error.message : String(error),
      }),
    )

    // Back to the library, which says why the score was not opened.
    function refuse(why: string) {
      if (closing.signal.aborted) return
      setRefusal(why)
      location.hash = '#/'
    }

    // Shows a score that was read, once the editor is fetched and `start`
    // has made the score the open one. Until then its title stands for it.
    async function show(
      title: string,
      start: (editing: Editing) => Promise<void>,
      open: Open,
    ) {
      if (closing.signal.aborted) return
      setOpening({ address: open.address, title })
      const part = await fetched
      if ('refusal' in part) {
        refuse(part.refusal)
        return
      }
      const { editing } = part
      try {
        await start(editing)
      } catch {
        refuse(`“${title}” didn’t open. Reload the page, then open it again.`)
        return
      }
      if (closing.signal.aborted) return
      setRefusal(undefined)
      setOpened({ ...open, Screen: editing.EditorScreen })
    }

    const refuseUnread = () =>
      refuse('The score couldn’t be read from storage. Reload the page.')

    // Shows what is no score of notes in the part of the app that is its own,
    // once that is fetched.
    async function showWith<Part>(
      from: string,
      title: string,
      loadPart: () => Promise<Part>,
      open: (part: Part) => void,
    ) {
      setOpening({ address: from, title })
      try {
        const part = await loadPart()
        if (closing.signal.aborted) return
        setRefusal(undefined)
        open(part)
      } catch (error) {
        refuse(error instanceof Error ? error.message : String(error))
      }
    }

    const showPages = (from: string, stored: StoredPiece, list?: ReadIn) =>
      showWith(from, stored.title, loadPages, ({ PagesScreen }) => {
        const open = { address: from, stored, ...(list && { list }) }
        setOpenPages({ ...open, Screen: PagesScreen })
      })

    const showSong = (
      from: string,
      stored: StoredSong,
      held: Held,
      list?: ReadIn,
    ) =>
      showWith(from, stored.title, loadSongs, (songs) => {
        setOpenSong({
          address: from,
          id: stored.id,
          open: songs.openStoredSong(stored, held, closing.signal, (saved) => {
            lastSave = saved
          }),
          ...(list && { list }),
          Screen: songs.SongScreen,
        })
      })

    // A score read in a list opens for reading, and one alone or in a book for
    // viewing.
    async function openFromLibrary(from: string, id: string, list?: ReadIn) {
      // Held before the score is read, so that a place's change to it is
      // either read here or left to the editor.
      const held = await holdOpen(id)
      letGo = held.letGo
      if (closing.signal.aborted) {
        letGo()
        return
      }
      const read = await Promise.all([
        loadScore(id),
        loadReport(id),
        loadPiece(id),
        loadSong(id),
      ]).catch(() => 'unread' as const)
      if (read === 'unread') {
        refuseUnread()
        return
      }
      const [stored, report, piece, song] = read
      const isOpened = stored ?? piece ?? song
      if (isOpened && !closing.signal.aborted) noteOpened(isOpened)
      if (!stored) {
        if (closing.signal.aborted) return
        if (piece) await showPages(from, piece, list)
        else if (song) await showSong(from, song, held, list)
        else location.hash = '#/'
        return
      }
      await show(
        stored.title,
        (editing) =>
          editing.edit(
            stored,
            list !== undefined && !list.isBook,
            held,
            closing.signal,
            (saved) => {
              lastSave = saved
            },
          ),
        { address: from, id, ...(report && { report }), ...(list && { list }) },
      )
    }

    // A list that no longer has the score, as when it was deleted, shows
    // its own page, and one that is gone the library.
    async function openFromList(from: string, list: string, score: string) {
      const found = await readIn(list, score).catch(() => 'unread' as const)
      if (closing.signal.aborted) return
      if (found === 'unread') refuseUnread()
      else if (found) await openFromLibrary(from, score, found)
      else location.replace(listAddress(list))
    }

    // A score or a song from a link has no pages, and nothing of it is saved.
    async function openFromLink(link: string) {
      const linked = await openLink(link).catch((error: unknown) => {
        if (!(error instanceof LinkError)) throw error
        return error
      })
      if (linked instanceof LinkError) {
        if (closing.signal.aborted) return
        setRefusal(linked.message)
        location.replace('#/')
        return
      }
      const { content, alreadyThere } = linked
      if ('song' in content) {
        const { song } = content
        await showWith(link, song.title, loadSongs, (songs) => {
          setOpenSong({
            address: link,
            id: song.id,
            open: songs.openLinkedSong(song),
            linked: { alreadyThere },
            Screen: songs.SongScreen,
          })
        })
        return
      }
      const { score } = content
      await show(
        score.title,
        (editing) => editing.view(score, closing.signal),
        { address: link, id: score.id, linked: { alreadyThere } },
      )
    }

    async function openStored(from: string) {
      await askFirst()
      if (closing.signal.aborted) return
      const listed = listedAt(from)
      if (listed?.score) await openFromList(from, listed.list, listed.score)
      else {
        const id = decodeURIComponent(from.slice(IN_LIBRARY.length))
        await openFromLibrary(from, id)
      }
    }

    if (isSharedLink(address)) void openFromLink(address)
    else void openStored(address)
    return () => {
      closing.abort()
      // The score stays held until its last save is stored, so that no
      // place's change comes between the two.
      if (letGo) void lastSave.then(letGo)
      setOpened(undefined)
      setOpenPages(undefined)
      setOpenSong(undefined)
      setOpening(undefined)
    }
  }, [address])

  // Opens a score that was just imported, whose report is stored.
  function showImported(id: string, report: ImportReport) {
    setImported({ id, report })
    location.hash = `#/score/${encodeURIComponent(id)}`
  }

  function showRead(id: string, told: Told[]) {
    setReadAs({ id, told })
    location.hash = `#/score/${encodeURIComponent(id)}`
  }

  // A score whose report can't be stored is opened all the same.
  async function openImported(id: string, report: ImportReport) {
    await keepReport(id, report).catch(() => undefined)
    showImported(id, report)
  }

  if (list) return <ListOpener key={list} id={list} />
  if (book) {
    return <CutOpener key={book} book={book} onImported={showImported} />
  }
  if (!address) {
    return (
      <Library
        refusal={refusal}
        onImported={(id, report) => void openImported(id, report)}
        onSongRead={showRead}
      />
    )
  }
  if (openPages?.address === address) {
    const { Screen, stored, list } = openPages
    return (
      <Screen
        key={address}
        stored={stored}
        list={list}
        onImported={showImported}
      />
    )
  }
  if (openSong?.address === address) {
    const { Screen, id, open, linked, list } = openSong
    return (
      <Screen
        key={address}
        open={open}
        linked={linked}
        list={list}
        told={readAs?.id === id ? readAs.told : []}
        onToldClosed={() => setReadAs(undefined)}
        onImported={(id, report) => void openImported(id, report)}
      />
    )
  }
  if (opened?.address !== address) {
    return (
      <Opening
        title={opening?.address === address ? opening.title : undefined}
      />
    )
  }
  return (
    <opened.Screen
      linked={opened.linked}
      list={opened.list}
      report={imported?.id === opened.id ? imported.report : undefined}
      keptReport={opened.report}
      onReportClosed={() => setImported(undefined)}
      onSongRead={showRead}
    />
  )
}
