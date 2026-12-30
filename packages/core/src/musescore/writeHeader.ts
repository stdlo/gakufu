// Writes the title, the credits, and the text on the page as MusicXML.

import {
  child,
  childrenNamed,
  childText,
  element,
  type XmlElement,
} from '../musicxml/xml.ts'
import { plainText } from './values.ts'

const CREATORS = ['composer', 'arranger', 'lyricist', 'poet', 'translator']

// The frames that hold text apart from the staves.
const FRAMES = ['VBox', 'TBox']

// What MusicXML calls the text of a frame in these styles.
const CREDIT_TYPES: Record<string, string> = {
  title: 'title',
  subtitle: 'subtitle',
  composer: 'composer',
  lyricist: 'lyricist',
  poet: 'lyricist',
}

export function writeHeader(score: XmlElement): XmlElement[] {
  const property = (name: string) =>
    childrenNamed(score, 'metaTag')
      .find((tag) => tag.attributes['name'] === name)
      ?.text.trim() ?? ''
  const [staff] = childrenNamed(score, 'Staff')
  const isAfterMusic = (frame: XmlElement) => {
    const inOrder = staff?.children ?? []
    return !inOrder
      .slice(inOrder.indexOf(frame))
      .some(({ name }) => name === 'Measure')
  }
  // The texts of the frames before the first measure, between lines, and after
  // the last.
  const texts = (staff?.children ?? [])
    .filter(({ name }) => FRAMES.includes(name))
    .flatMap((frame) =>
      childrenNamed(frame, 'Text').map((text) => ({
        text,
        style: childText(text, 'style')?.toLowerCase() ?? '',
        isUnder: isAfterMusic(frame),
      })),
    )
  // A score whose properties were never filled in says its title and
  // composer only on the page.
  const onPage = (style: string) =>
    plainText(
      child(texts.find((one) => one.style === style)?.text, 'text'),
    ).trim()
  const movementTitle = property('movementTitle')
  const workTitle =
    property('workTitle') || (movementTitle ? '' : onPage('title'))
  const written = (name: string, text: string) =>
    text ? [element(name, {}, text)] : []
  return [
    element('work', {}, written('work-title', workTitle)),
    ...written('movement-title', movementTitle),
    element('identification', {}, [
      ...CREATORS.flatMap((type) => {
        const name =
          property(type) || (type === 'composer' ? onPage('composer') : '')
        return name ? [element('creator', { type }, name)] : []
      }),
      ...written('rights', property('copyright')),
    ]),
    ...texts.map(({ text, style, isUnder }) =>
      element('credit', {}, [
        ...(CREDIT_TYPES[style]
          ? [element('credit-type', {}, CREDIT_TYPES[style])]
          : []),
        element(
          'credit-words',
          isUnder ? { 'default-y': '0' } : {},
          plainText(child(text, 'text')),
        ),
      ]),
    ),
  ]
}
