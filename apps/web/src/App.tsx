import { isSharedLink, LinkError, type ImportReport } from '@gakufu/core'
import type { Told } from '@gakufu/song'
import { useEffect, useRef, useState } from 'react'
import { useAppKey } from './appKeys.ts'
import { bookAt } from './book/address.ts'
import { loadPiece } from './book/books.ts'
import {
  comingAt,
  IN_LIBRARY,
  namedAt,
  readIn,
  type Coming,
  type Linked,
} from './coming.ts'
import { loadReport, loadScore, type KeptReport } from './db.ts'
import { isFullScreen, setFullScreen } from './fullScreen.ts'
import { Fetched } from './Fetched.tsx'
import { FileNotice, type RefusedFile } from './FileNotice.tsx'
import { useFilesDropped } from './filesDropped.ts'
import { whyNoFile } from './filesRefused.ts'
import { keepReport } from './keepReport.ts'
import { Library, type OfPages } from './Library.tsx'
import {
  loadEditing,
  loadListPage,
  loadPages,
  loadSongSheet,
  loadTools,
} from './lazy.ts'
import { currentPointer } from './pointer.ts'
import { isOnlyRead, type ReadIn } from './ListSteps.tsx'
import { listAddress, listedAt } from './lists.ts'
import { Opening } from './Opening.tsx'
import { noteOpened } from './opened.ts'
import { isOfPages, openChosen } from './openedFile.ts'
import { showMore } from './more/Sheet.tsx'
import { askFirst, holdOpen, type Held } from './place.ts'
import { PointedAt } from './PointedAt.tsx'
import { ScrollBox } from './ScrollBox.tsx'
import { openLink } from './sharing.ts'
import { loadSong } from './song/songs.ts'
import type { StoredPiece, StoredSong } from './stored.ts'
import { isInTools } from './tools/address.ts'
import { useToolWindows } from './toolWindows.ts'

type Editing = Awaited<ReturnType<typeof loadEditing>>
type Pages = Awaited<ReturnType<typeof loadPages>>
type Songs = Awaited<ReturnType<typeof loadSongSheet>>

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
  linked?: Linked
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
  linked?: Linked
  list?: ReadIn
  Screen: Songs['SongScreen']
}

// What stands in place of a screen that could not be fetched.
function NotShown({ why }: { why: string }) {
  return (
    <main className="library">
      <ScrollBox>
        <p className="problem" role="alert">
          {why}
        </p>
        <a href="#/">Back to the library</a>
      </ScrollBox>
    </main>
  )
}

function notShown(why: string) {
  return <NotShown why={why} />
}

export function App() {
  const [address, setAddress] = useState(scoreAddress)
  const [list, setList] = useState(listPage)
  const [book, setBook] = useState(() => bookAt(location.hash))
  // Whether the tools are open, over everything else, and the address they were
  // opened from, if that was one of the app's.
  const [isTooling, setTooling] = useState(() => isInTools(location.hash))
  const [from, setFrom] = useState<string>()
  // The score that is open, and the screen that shows it.
  const [opened, setOpened] = useState<
    Open & { Screen: Editing['EditorScreen'] }
  >()
  const [openPages, setOpenPages] = useState<OpenPages>()
  const [openSong, setOpenSong] = useState<OpenSong>()
  // What is being opened, once it is read.
  const [coming, setComing] = useState<{ address: string; what?: Coming }>()
  // Why the last score was not opened, which the library says.
  const [refusal, setRefusal] = useState<string>()
  // Why the last file was not opened, until that is closed or another is.
  const [refusedFile, setRefusedFile] = useState<RefusedFile>()
  // The pages that the library asks about.
  const [ofPages, setOfPages] = useState<OfPages>()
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
    // The list that what is open is read in.
    let readFrom = listedAt(location.hash)?.list
    // The screen stays as it is for the moment it takes to read what comes, so
    // that every bar of what it goes over to is in its place at once.
    const onHash = async (event?: HashChangeEvent) => {
      const { hash } = location
      setTooling(isInTools(hash))
      if (isInTools(hash)) {
        const before = event && new URL(event.oldURL).hash
        if (before !== undefined && !isInTools(before)) setFrom(before || '#/')
        return
      }
      const to = scoreAddress()
      if (to) {
        const what = isSharedLink(to) ? undefined : await comingAt(to)
        if (location.hash !== hash) return
        setComing({ address: to, ...(what && { what }) })
      }
      const listed = to ? listedAt(to)?.list : undefined
      if (!listed || listed !== readFrom) setFullScreen(false)
      readFrom = listed
      // Why the last one was not opened is no longer news as another is asked
      // for.
      if (to) setRefusal(undefined)
      setRefusedFile(undefined)
      const list = listPage()
      const book = bookAt(hash)
      // What the library asks goes with it.
      if (to || list || book) setOfPages(undefined)
      setAddress(to)
      setList(list)
      setBook(book)
    }
    void onHash()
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
    // has made the score the open one.
    async function show(
      title: string,
      start: (editing: Editing) => Promise<void>,
      open: Open,
    ) {
      if (closing.signal.aborted) return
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
      setOpened({ ...open, Screen: editing.EditorScreen })
    }

    const refuseUnread = () =>
      refuse('The score couldn’t be read from storage. Reload the page.')

    // Shows what is no score of notes in the part of the app that is its own,
    // once that is fetched.
    async function showWith<Part>(
      loadPart: () => Promise<Part>,
      open: (part: Part) => void,
    ) {
      try {
        const part = await loadPart()
        if (closing.signal.aborted) return
        open(part)
      } catch (error) {
        refuse(error instanceof Error ? error.message : String(error))
      }
    }

    const showPages = (from: string, stored: StoredPiece, list?: ReadIn) =>
      showWith(loadPages, ({ PagesScreen }) => {
        const open = { address: from, stored, ...(list && { list }) }
        setOpenPages({ ...open, Screen: PagesScreen })
      })

    const showSong = (
      from: string,
      stored: StoredSong,
      held: Held,
      list?: ReadIn,
    ) =>
      showWith(loadSongSheet, (songs) => {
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
    // viewing, unless the full screen is kept from the piece before.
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
            isFullScreen() || isOnlyRead(list, currentPointer() === 'touch'),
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
      const { content } = linked
      const { title } = 'song' in content ? content.song : content.score
      setComing({ address: link, what: { ...content, title, linked } })
      if ('song' in content) {
        const { song } = content
        await showWith(loadSongSheet, (songs) => {
          setOpenSong({
            address: link,
            id: song.id,
            open: songs.openLinkedSong(song),
            linked,
            Screen: songs.SongScreen,
          })
        })
        return
      }
      const { score } = content
      await show(
        score.title,
        (editing) => editing.view(score, closing.signal),
        { address: link, id: score.id, linked },
      )
    }

    async function openStored(from: string) {
      await askFirst()
      if (closing.signal.aborted) return
      const { id, list } = namedAt(from)
      if (list) await openFromList(from, list, id)
      else await openFromLibrary(from, id)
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

  function askAbout(files: File[]) {
    setOfPages((before) => ({ files, choice: (before?.choice ?? 0) + 1 }))
  }

  // Off the library, and in the tools over it, a file that is chosen or dropped
  // is opened as the library opens one. Where it can't be, the screen stays, with
  // why said over it.
  const isOffLibrary = Boolean(list || book || address) || isTooling
  const chooser = useRef<HTMLInputElement>(null)
  async function openFiles(files: File[]) {
    if (files.length === 0) return
    const why = whyNoFile()
    if (why) return setRefusedFile({ why })
    if (files.every(isOfPages)) {
      return setRefusedFile({
        why: 'The library imports PDFs and photos.',
        pages: files,
      })
    }
    setRefusedFile(undefined)
    const opened = await openChosen(files)
    if ('refusal' in opened) setRefusedFile({ why: opened.refusal })
    else if ('told' in opened) showRead(opened.id, opened.told)
    else if (opened.report) void openImported(opened.id, opened.report)
    else location.hash = `#/score/${encodeURIComponent(opened.id)}`
  }
  const openOffLibrary = isOffLibrary
    ? (files: File[]) => void openFiles(files)
    : undefined
  useFilesDropped(openOffLibrary)
  function chooseFile() {
    const why = whyNoFile()
    if (why) setRefusedFile({ why })
    else chooser.current?.click()
  }
  useAppKey('open', isOffLibrary ? chooseFile : undefined)
  // The tools answer it themselves.
  useAppKey('more', isTooling ? undefined : () => showMore())

  async function showTools() {
    const { ToolsScreen } = await loadTools()
    return <ToolsScreen from={from} />
  }

  const hasToolWindows = useToolWindows().open.length > 0
  async function showToolWindows() {
    const { ToolWindows } = await loadTools()
    return <ToolWindows />
  }

  async function showList(id: string) {
    const ListPage = await loadListPage()
    return <ListPage id={id} />
  }

  // A book that is gone opens the library.
  async function showCutting(id: string, left: AbortSignal) {
    const { CutScreen, openCutting } = await loadPages()
    const opened = await openCutting(id)
    if (opened) return <CutScreen opened={opened} onImported={showImported} />
    if (!left.aborted) location.replace('#/')
  }

  // A book's list has the id of the book, so each key says which it is of.
  function screen() {
    if (list) {
      return (
        <Fetched
          key={`list ${list}`}
          load={() => showList(list)}
          refused={notShown}
        />
      )
    }
    if (book) {
      return (
        <Fetched
          key={`cut ${book}`}
          load={(left) => showCutting(book, left)}
          refused={notShown}
        />
      )
    }
    if (!address) {
      return (
        <Library
          refusal={refusal}
          isUnderTools={isTooling}
          ofPages={ofPages}
          onPages={askAbout}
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
          coming={coming?.address === address ? coming.what : undefined}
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

  const fileNotice = refusedFile && (
    <FileNotice
      refused={refusedFile}
      onImport={(pages) => {
        setRefusedFile(undefined)
        // The library asks once it is on the screen.
        window.addEventListener('hashchange', () => askAbout(pages), {
          once: true,
        })
        location.hash = '#/'
      }}
      onClose={() => setRefusedFile(undefined)}
    />
  )

  // The tools come first, so that what they open is found before what has its
  // name under them.
  return (
    <>
      {isTooling && (
        <div className="tools-over">
          {fileNotice}
          <Fetched load={showTools} refused={notShown} />
        </div>
      )}
      <div className="under-tools" inert={isTooling}>
        {screen()}
      </div>
      {hasToolWindows && !isTooling && (
        <Fetched
          load={showToolWindows}
          refused={(why) => (
            <p className="update" data-lies-over="notice" role="alert">
              {why}
            </p>
          )}
        />
      )}
      {!isTooling && fileNotice}
      <PointedAt />
      {isOffLibrary && (
        <input
          ref={chooser}
          type="file"
          multiple
          hidden
          onChange={({ target }) => {
            void openFiles([...(target.files ?? [])])
            target.value = ''
          }}
        />
      )}
    </>
  )
}
