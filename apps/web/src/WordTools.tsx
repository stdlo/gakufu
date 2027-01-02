import { Tool, type Run } from './Tool.tsx'

// What a word under a note is typed with besides its letters: the hyphen, which a
// phone's keyboard has on another page of its keys, a space in the word, since the
// keyboard's own goes to the next note, the verses, and the words a note earlier
// or later.
export function WordTools({ run }: { run: Run }) {
  return (
    <>
      <Tool id="carryOn" run={run} symbol="-" />
      <Tool id="wordSpace" run={run} text="Space" />
      <Tool id="previousVerse" run={run} icon="up" />
      <Tool id="nextVerse" run={run} icon="down" />
      <Tool
        id="wordsEarlier"
        run={run}
        text="Earlier"
        label="Words one note earlier"
      />
      <Tool
        id="wordsLater"
        run={run}
        text="Later"
        label="Words one note later"
      />
    </>
  )
}
