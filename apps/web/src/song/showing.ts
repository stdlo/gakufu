// What makes, shows, and changes the songs in the library, in files of its own
// that are fetched when one is first used.

import './song.css'

export {
  beginSong,
  duplicateSong,
  saveSong,
  songOfWords,
} from './changeSongs.ts'
export { openStoredSong, type OpenSong } from './openSong.ts'
export { SongScreen } from './SongScreen.tsx'
