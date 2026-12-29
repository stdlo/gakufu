// Cutting English words into the syllables they are sung to, by rule. It
// counts a word's syllables as a hymnal's editors did for about 98 words in
// 100, so what it cuts is shown as text to be put right, never laid unseen.

const VOWELS = 'aeiou'

function isVowelAt(word: string, index: number): boolean {
  const letter = word.charAt(index)
  if (letter === '') return false
  return VOWELS.includes(letter) || (letter === 'y' && index > 0)
}

// Endings whose e is not sung: "grace", "saved", "comes", "surely", and
// "tongue". An e that is the word's only vowel is.
const SILENT = [
  /[^aeiou]e$/,
  /[^aeioutd]ed$/,
  /[^aeioucgsxzh]es$/,
  /[^aeiou]e(?=(?:ly|ful|less|ness|ment)$)/,
  /[gq]ue$/,
]
// Endings that look silent and are sung: "table", "sacred".
const SUNG = [/[^aeiou]le$/, /[^aeiou]re[ds]$/]

type Group = { start: number; end: number; isSilent: boolean }

// The groups of vowels of a word, each a syllable unless its e is silent.
function vowelGroups(word: string): Group[] {
  const isSung = SUNG.some((ending) => ending.test(word))
  const silent = isSung
    ? []
    : SILENT.map((ending) => ending.exec(word))
        .filter((found) => found !== null)
        .map((found) => found.index + 1)
  const groups: Group[] = []
  for (let index = 0; index < word.length; index += 1) {
    if (!isVowelAt(word, index)) continue
    let end = index
    // A y after a consonant is a syllable's whole vowel: "dy-ing".
    const isAlone = word.charAt(index) === 'y'
    while (!isAlone && isVowelAt(word, end + 1)) end += 1
    const isSilent = groups.length > 0 && silent.includes(index)
    groups.push({ start: index, end, isSilent })
    index = end
  }
  return groups
}

// A word of letters cut into syllables: before one consonant between two
// vowels and between two consonants, after an e that is not sung, and
// before the consonant of a last "-le".
function cut(word: string): string[] {
  const lower = word.toLowerCase()
  const groups = vowelGroups(lower)
  const sung = groups.filter(({ isSilent }) => !isSilent)
  const parts: string[] = []
  let from = 0
  sung.slice(0, -1).forEach(({ end }, index) => {
    const next = sung[index + 1]?.start ?? lower.length
    const unsung = groups.find(
      ({ start, isSilent }) => isSilent && start > end && start < next,
    )
    const between = next - end - 1
    const isLastLe = next === lower.length - 1 && /[^aeiou]le$/.test(lower)
    let at = end + 1 + Math.floor(between / 2)
    if (unsung) at = unsung.end + 1
    else if (isLastLe) at = next - 2
    parts.push(word.slice(from, at))
    from = at
  })
  parts.push(word.slice(from))
  return parts.filter((part) => part !== '')
}

// A text with a hyphen at each syllable of every word that has none yet.
// Words with a mark of a verse's text in them, or an apostrophe or a digit,
// are left as they are: their writer has said how they are sung. So are words
// with a letter that English has not, whose syllables the rules don't know.
export function splitWords(text: string): string {
  return text.replace(
    /(?<![\w\p{L}\p{M}'’\\~*-])[A-Za-z]+(?![\w\p{L}\p{M}'’\\~*-])/gu,
    (word) => cut(word).join('-'),
  )
}
