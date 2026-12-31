import type { ReadPages, ToRead } from '@gakufu/reader/page'

const NOTES = ['C', 'D', 'E']

// What homr gives for these pages, with a line of three measures on the first,
// of one whole note each, all of which it was sure of. `measuresFound` is how
// many of them it says a place for.
export function readingOf(
  pages: ToRead['pieces'][number],
  measuresFound = NOTES.length,
): ReadPages {
  const measures = NOTES.map(
    (step, index) =>
      `<measure number="${index + 1}"><attributes><divisions>1</divisions>` +
      '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>' +
      `<note><pitch><step>${step}</step><octave>5</octave></pitch>` +
      '<duration>4</duration><type>whole</type></note></measure>',
  )
  const staff = { left: 0, top: 40, right: 300, bottom: 60, unit: 5 }
  const reading = {
    systems: [[{ ...staff, bar_lines: [100, 200] }]],
    measures: Array.from({ length: measuresFound }, (_, index) => ({
      new_system: index === 0,
      notes: [
        {
          part: 0,
          staff: 1,
          start: 0,
          x: 50 + 100 * index,
          y: 50,
          probability: 0.95,
        },
      ],
    })),
  }
  return {
    musicXml:
      '<score-partwise version="4.0"><part-list><score-part id="P1"/>' +
      `</part-list><part id="P1">${measures.join('')}</part></score-partwise>`,
    pages: pages.map((page, index) => ({
      ...page,
      reading: index === 0 ? reading : { systems: [], measures: [] },
    })),
  }
}
