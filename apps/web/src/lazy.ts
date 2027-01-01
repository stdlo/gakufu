// The parts of the app that are fetched when first used, each in files of
// its own, so the library starts without them.

import type { ComponentType } from 'react'
import type { HelpEntriesProps } from './HelpPopover.tsx'
import type { PartFormProps } from './PartAsScore.tsx'
import type { ReadElsewhereProps } from './ReadElsewhere.tsx'

// Whether the server no longer has the build this page was loaded from: a
// newer one has been published since. This script is one of the build's
// files, named after what it holds. Only its headers are asked for, which
// the service worker leaves to the server.
async function isBuildReplaced(): Promise<boolean> {
  try {
    const answer = await fetch(import.meta.url, {
      method: 'HEAD',
      cache: 'no-store',
    })
    return answer.status === 404
  } catch {
    return false
  }
}

// Has the service worker fetch the newer build now, so that the notice of
// it comes and a reload shows it. A page with no service worker gets the
// newer build from the server by reloading.
function fetchNewerBuild(): void {
  if (!('serviceWorker' in navigator)) return
  void navigator.serviceWorker
    .getRegistration()
    .then((registration) => registration?.update())
    .catch(() => undefined)
}

// Why a part of the app was not fetched, in words to show.
export class NotFetched extends Error {}

// Fetches a part of the app. One that can't be fetched is refused in
// `unfetched`, the words for a network that failed, unless the server has
// a newer build in place of this one: then that is said, and the newer
// build is asked for.
async function fetched<Part>(
  fetchPart: () => Promise<Part>,
  unfetched: string,
): Promise<Part> {
  try {
    return await fetchPart()
  } catch (error) {
    if (!(await isBuildReplaced())) {
      throw new NotFetched(unfetched, { cause: error })
    }
    fetchNewerBuild()
    throw new NotFetched('Reload for the new build.', { cause: error })
  }
}

// The editor, with the notation it draws and the music fonts. It is most of
// the app, and the library uses none of it.
export function loadEditing(): Promise<typeof import('./editing.ts')> {
  return fetched(
    () => import('./editing.ts'),
    'The editor didn’t load. Check the network, then open it.',
  )
}

// How long a browser with no way to say it is idle is given to show the
// library, in milliseconds.
const SETTLE_MS = 200

// Fetches the editor once the page has nothing else to do, so the first
// score opens without waiting for it. A fetch that fails is tried again
// when a score is opened, which says so if it fails then too.
export function loadEditingWhenIdle(): void {
  const load = () => {
    void loadEditing().catch(() => undefined)
    void loadMusicXmlWriter().catch(() => undefined)
    void loadSlashChords().catch(() => undefined)
  }
  if ('requestIdleCallback' in window) requestIdleCallback(load)
  else setTimeout(load, SETTLE_MS)
}

// What keeps a book as its pages, shows it, and cuts any book into its pieces.
// Most visits have none.
export function loadPages(): Promise<typeof import('./book/showing.ts')> {
  return fetched(
    () => import('./book/showing.ts'),
    'The pages didn’t load. Check the network, then try again.',
  )
}

// What tells how pages stand with the server and this device, and fetches them or
// takes them off it. It is for who syncs and has books.
export function loadStanding(): Promise<typeof import('./book/standing.ts')> {
  return fetched(
    () => import('./book/standing.ts'),
    'It didn’t load. Check the network, then try again.',
  )
}

// The page a list is changed on. Most visits change none.
export async function loadListPage(): Promise<ComponentType<{ id: string }>> {
  const { ListPage } = await fetched(
    () => import('./ListPage.tsx'),
    'The list didn’t load. Check the network, then open it.',
  )
  return ListPage
}

// The steps to have a tab's own page hand it to Gakufu. Most visits read none.
export async function loadBringTabSteps(): Promise<ComponentType> {
  const { BringTabSteps } = await fetched(
    () => import('./BringTabSteps.tsx'),
    'The steps didn’t load. Check the network, then open them.',
  )
  return BringTabSteps
}

// What counts the issues of scores that were read from pages. Most visits have
// none that is not counted.
export function loadIssueCounts(): Promise<typeof import('./issueCounts.ts')> {
  return fetched(
    () => import('./issueCounts.ts'),
    'The issues couldn’t be counted. Check the network.',
  )
}

// What asks which part of a score a new one is made of. Most visits make none.
export async function loadPartForm(): Promise<ComponentType<PartFormProps>> {
  const { PartForm } = await fetched(
    () => import('./PartForm.tsx'),
    'It didn’t load. Check the network, then try again.',
  )
  return PartForm
}

// What makes a song sheet, shows it, and changes it. Most visits open scores
// alone.
export function loadSongs(): Promise<typeof import('./song/showing.ts')> {
  return fetched(
    () => import('./song/showing.ts'),
    'Songs didn’t load. Check the network, then try again.',
  )
}

// The same with the font its words are in, to show one.
export async function loadSongSheet(): ReturnType<typeof loadSongs> {
  const songs = await loadSongs()
  await songs.loadSongFont()
  return songs
}

// The readers of other programs' files. Most visits open none.
export function loadReaders(): Promise<typeof import('./readers.ts')> {
  return fetched(
    () => import('./readers.ts'),
    'What reads files didn’t load. Check the network, then open it.',
  )
}

// What reads the pages of a PDF or of photos, but for the reader itself, which
// it fetches in its turn. Most visits read none.
export function loadImportPages(): Promise<typeof import('./importPages.ts')> {
  return fetched(
    () => import('./importPages.ts'),
    'The reader didn’t load. Check the network, then “Read”.',
  )
}

// What reads a PDF with a script or a service. Most visits use neither.
export async function loadReadElsewhere(): Promise<
  ComponentType<ReadElsewhereProps>
> {
  const { ReadElsewhere } = await fetched(
    () => import('./ReadElsewhere.tsx'),
    'It didn’t load. Check the network, then open it again.',
  )
  return ReadElsewhere
}

// What makes a score of a pasted tab. Most visits paste none. It is asked of its
// own file: the package whole would bring it to wherever any of it is used.
export async function loadGuitarText(): Promise<
  typeof import('@gakufu/core/guitarText').importGuitarText
> {
  const { importGuitarText } = await fetched(
    () => import('@gakufu/core/guitarText'),
    'What reads a tab didn’t load. Check the network, then try again.',
  )
  return importGuitarText
}

// What reads soundfonts, for a sound the user imports. Most visits import
// none, and play none that was.
export function loadSoundfonts(): Promise<typeof import('./soundfonts.ts')> {
  return fetched(
    () => import('./soundfonts.ts'),
    'Importing didn’t load. Check the network, then try again.',
  )
}

type MusicXmlWriter =
  typeof import('@gakufu/core/musicxmlExport').exportMusicXml

let musicXmlWriter: MusicXmlWriter | undefined

// What writes a score as MusicXML, once it is here. Safari may refuse a file
// that is saved after the tap that asked for it, so it is fetched ahead of
// the tap, with the editor.
export function readyMusicXmlWriter(): MusicXmlWriter | undefined {
  return musicXmlWriter
}

export async function loadMusicXmlWriter(): Promise<MusicXmlWriter> {
  const { exportMusicXml } = await fetched(
    () => import('@gakufu/core/musicxmlExport'),
    'Exporting didn’t load. Check the network, then try again.',
  )
  musicXmlWriter = exportMusicXml
  return exportMusicXml
}

type SlashChords = typeof import('@gakufu/theory/slashChords').withSlashChords

let slashChords: SlashChords | undefined

// What gives the slashes of a score their chords, for a MIDI file of it, once
// it is here. It is fetched ahead of the tap, as what writes MusicXML is, and
// brings the guitar's chord shapes, which only the editor has otherwise.
export function readySlashChords(): SlashChords | undefined {
  return slashChords
}

export async function loadSlashChords(): Promise<SlashChords> {
  const { withSlashChords } = await fetched(
    () => import('@gakufu/theory/slashChords'),
    'Exporting didn’t load. Check the network, then try again.',
  )
  slashChords = withSlashChords
  return withSlashChords
}

// What makes a link that holds a score, and reads one. Most visits do
// neither.
export function loadLinks(): Promise<typeof import('@gakufu/core/link')> {
  return fetched(
    () => import('@gakufu/core/link'),
    'Links didn’t load. Check the network, then try again.',
  )
}

// What Help holds. It is read from the table of every command, which is
// most of the editor.
export async function loadHelpEntries(): Promise<
  ComponentType<HelpEntriesProps>
> {
  const { HelpEntries } = await fetched(
    () => import('./Help.tsx'),
    'Help didn’t load. Check the network, then open it.',
  )
  return HelpEntries
}

// What shows the lists of what changed. Most visits don't look at them.
export function loadWhatChanged(): Promise<typeof import('./WhatChanged.tsx')> {
  return fetched(
    () => import('./WhatChanged.tsx'),
    'The list didn’t load. Check the network.',
  )
}

// The tuner, the metronome, and Record, which most visits need none of.
export function loadTools(): Promise<typeof import('./tools/showing.ts')> {
  return fetched(
    () => import('./tools/showing.ts'),
    'The tools didn’t load. Check the network, then open them.',
  )
}

// The place's panel, with what keeps scores at one. Most visits have no
// place.
export async function loadPlacePanel(): Promise<ComponentType> {
  const { PlacePanel } = await fetched(
    () => import('./place/PlacePanel.tsx'),
    'It didn’t load. Check the network.',
  )
  return PlacePanel
}

// The list of who uses the server, which only its admin opens.
export async function loadPeoplePanel(): Promise<ComponentType> {
  const { PeoplePanel } = await fetched(
    () => import('./place/PeoplePanel.tsx'),
    'It didn’t load. Check the network.',
  )
  return PeoplePanel
}

// Whom the features being tried are on for, which only an admin opens.
export async function loadFeaturesPanel(): Promise<ComponentType> {
  const { FeaturesPanel } = await fetched(
    () => import('./place/FeaturesPanel.tsx'),
    'It didn’t load. Check the network.',
  )
  return FeaturesPanel
}

// What reads a code with the camera. Only a device that is being added to
// others scans one.
export function loadCamera(): Promise<typeof import('./place/camera.ts')> {
  return fetched(
    () => import('./place/camera.ts'),
    'The scanner didn’t load. Type the code.',
  )
}
