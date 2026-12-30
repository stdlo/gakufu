// What makes, shows, changes, and gives away the songs in the library, in files
// of its own that are fetched when one is first used.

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
