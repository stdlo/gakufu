// A song given away: in a link, as a file of Gakufu's own, and as ChordPro for
// other programs.

import { songToChordPro, songToFile, type Song, type Told } from '@gakufu/song'
import { songToLink } from '@gakufu/song/link'
import { download, fileName, saveGakufuFile } from '../download.ts'
import { shareAs, type SharedAs } from '../sharing.ts'

export function saveSongCopy(song: Song): void {
  saveGakufuFile(song.title, songToFile(song))
}

// Saves a song as ChordPro, and gives what it has there in another way. A phone
// that is told what is in it saves the file with an ending of its own.
export function saveChordPro(song: Song): Told[] {
  const { text, told } = songToChordPro(song)
  download(`${fileName(song.title)}.cho`, text, 'application/octet-stream')
  return told
}

export function shareSong(song: Song): Promise<SharedAs | undefined> {
  return shareAs(song.title, (page) => songToLink(song, page))
}
