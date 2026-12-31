// What makes, shows, changes, and gives away the songs in the library, in files
// of its own that are fetched when one is first used.

import { loadFonts } from '../fonts.ts'
import './song.css'

export { songFromLink } from '@gakufu/song/link'
export {
  beginSong,
  duplicateSong,
  saveSong,
  songOfWords,
} from './changeSongs.ts'
export { makeSheetMusic, makeSong } from './conversions.ts'
export { openLinkedSong, openStoredSong, type OpenSong } from './openSong.ts'
export { saveChordPro, saveSongCopy, shareSong } from './songFiles.ts'
export { SongScreen } from './SongScreen.tsx'

// The letters of the words and of the chords over them, as `song.css` has them.
export function loadSongFont(): Promise<void> {
  const face = "1rem 'Iosevka Charon Mono'"
  return loadFonts([face, `700 ${face}`])
}
