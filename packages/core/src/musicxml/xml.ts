// XML as a plain tree that keeps its elements in order, read with saxes
// and written here.

import { SaxesParser } from 'saxes'

export type XmlElement = {
  name: string
  attributes: Record<string, string>
  children: XmlElement[]
  text: string
  // How many characters of its parent's text come before it.
  textBefore: number
}

// A file that can't be imported at all, with a message for the user.
export class MusicXmlError extends Error {
  override name = 'MusicXmlError'
}

// MusicXML nests about ten deep, and the engine's own files little more.
const DEEPEST_NESTING = 100

export function parseXml(source: string): XmlElement {
  const document = element('')
  const open = [document]
  const parser = new SaxesParser()
  parser.on('opentag', (tag) => {
    if (open.length > DEEPEST_NESTING) {
      throw new MusicXmlError(
        'The elements of the XML file are nested too deeply to read.',
      )
    }
    const parent = open.at(-1)
    const opened = {
      ...element(tag.name, tag.attributes),
      textBefore: parent?.text.length ?? 0,
    }
    parent?.children.push(opened)
    open.push(opened)
  })
  const addText = (text: string) => {
    const current = open.at(-1)
    if (current) current.text += text
  }
  parser.on('text', addText)
  parser.on('cdata', addText)
  parser.on('closetag', () => {
    open.pop()
  })
  try {
    parser.write(source).close()
  } catch (error) {
    if (error instanceof MusicXmlError) throw error
    throw new MusicXmlError('The file is not well-formed XML.', {
      cause: error,
    })
  }
  const root = document.children[0]
  if (!root) throw new MusicXmlError('The file is empty.')
  return root
}

export function element(
  name: string,
  attributes: Record<string, string> = {},
  content: string | number | XmlElement[] = [],
): XmlElement {
  return Array.isArray(content)
    ? { name, attributes, children: content, text: '', textBefore: 0 }
    : { name, attributes, children: [], text: String(content), textBefore: 0 }
}

export function childrenNamed(parent: XmlElement, name: string): XmlElement[] {
  return parent.children.filter((candidate) => candidate.name === name)
}

export function child(
  parent: XmlElement | undefined,
  name: string,
): XmlElement | undefined {
  return parent?.children.find((candidate) => candidate.name === name)
}

// The trimmed text of a child, or undefined when there is none.
export function childText(
  parent: XmlElement | undefined,
  name: string,
): string | undefined {
  return child(parent, name)?.text.trim() || undefined
}

export function childNumber(
  parent: XmlElement | undefined,
  name: string,
): number | undefined {
  return toNumber(childText(parent, name))
}

export function toNumber(text: string | undefined): number | undefined {
  if (!text?.trim()) return undefined
  const value = Number(text)
  return Number.isFinite(value) ? value : undefined
}

export function descendants(parent: XmlElement, name: string): XmlElement[] {
  return parent.children.flatMap((candidate) => {
    const inside = descendants(candidate, name)
    return candidate.name === name ? [candidate, ...inside] : inside
  })
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  '\t': '&#9;',
  '\n': '&#10;',
  '\r': '&#13;',
}

function escape(text: string): string {
  return (
    text
      // XML 1.0 has no way to write these characters, escaped or not.
      // oxlint-disable-next-line no-control-regex
      .replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
      .toWellFormed()
      .replace(/[&<>"\t\n\r]/g, (character) => ESCAPES[character] ?? character)
  )
}

export function formatXml(root: XmlElement, indent = ''): string {
  const attributes = Object.entries(root.attributes)
    .map(([name, value]) => ` ${name}="${escape(value)}"`)
    .join('')
  const start = `${indent}<${root.name}${attributes}`
  if (root.children.length > 0) {
    const inside = root.children
      .map((nested) => formatXml(nested, `${indent}  `))
      .join('')
    return `${start}>\n${inside}${indent}</${root.name}>\n`
  }
  if (root.text === '') return `${start}/>\n`
  return `${start}>${escape(root.text)}</${root.name}>\n`
}
