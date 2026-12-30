// A song given away as a file of Gakufu's own.

import { songToFile, type Song } from '@gakufu/song'
import { saveGakufuFile } from '../download.ts'

export function saveSongCopy(song: Song): void {
  saveGakufuFile(song.title, songToFile(song))
}
