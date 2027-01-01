// The words the app's source can show, read from its syntax tree: the
// labels of its controls, its sentences, the steps of how to do something,
// and the lines of an import's report.

import { glob, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseSync } from 'vite'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

export type Shown = { file: string; text: string }

type Node = { type: string; [key: string]: unknown }

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && 'type' in value
}

function nodesOf(value: unknown): Node[] {
  return (Array.isArray(value) ? value : [value]).filter(isNode)
}

// The attributes that name a control or are what it says of itself.
const NAMING = [
  'aria-label',
  'aria-description',
  'title',
  'label',
  'says',
  'text',
  'legend',
  'placeholder',
]

// The elements whose words are a label.
const LABELLED = [
  'button',
  'legend',
  'summary',
  'option',
  'h1',
  'h2',
  'h3',
  'h4',
]

// The text an expression is, when it is made of nothing but literals,
// templates, and sums of them. A value in it counts as one letter.
function textOf(node: Node | undefined): string | undefined {
  if (node?.type === 'Literal') {
    return typeof node.value === 'string' ? node.value : undefined
  }
  if (node?.type === 'TemplateLiteral') {
    return nodesOf(node.quasis)
      .map((quasi) => (isNode(quasi.value) ? '' : cookedOf(quasi)))
      .join('…')
  }
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    const [left, right] = [node.left, node.right].map((side) =>
      textOf(isNode(side) ? side : undefined),
    )
    if (left === undefined && right === undefined) return undefined
    return (left ?? '…') + (right ?? '…')
  }
  return undefined
}

// The texts an expression can be: both of a choice between two.
function textsOf(node: Node | undefined): string[] {
  if (node?.type === 'ConditionalExpression') {
    return [node.consequent, node.alternate].flatMap((one) =>
      textsOf(isNode(one) ? one : undefined),
    )
  }
  const text = textOf(node)
  return text === undefined ? [] : [text]
}

function cookedOf(quasi: Node): string {
  const { value } = quasi
  return typeof value === 'object' && value !== null && 'cooked' in value
    ? String(value.cooked)
    : ''
}

// The words that stand straight inside an element, with a value among them
// as one letter.
function wordsIn(element: Node): string {
  return nodesOf(element.children)
    .map((child) => {
      if (child.type === 'JSXText') return String(child.value)
      if (child.type !== 'JSXExpressionContainer') return ''
      const { expression } = child
      return isNode(expression) && expression.type !== 'JSXEmptyExpression'
        ? (textOf(expression) ?? '…')
        : ''
    })
    .join('')
    .replaceAll(/\s+/g, ' ')
    .trim()
}

function nameOf(node: unknown): string {
  return isNode(node) && typeof node.name === 'string' ? node.name : ''
}

// What a table of controls calls one.
const NAMED = ['label', 'title', 'name']

// How a line is added to an import's report.
const REPORTED = ['dropped', 'changed', 'tidied', 'guessed']

function collect(
  node: Node,
  file: string,
  found: Found,
  isInStep = false,
): void {
  const add = (to: Shown[], texts: string[]) =>
    to.push(...texts.map((text) => ({ file, text })))
  if (node.type === 'ImportDeclaration' || node.type === 'TSLiteralType') return
  if (node.type === 'JSXAttribute' && NAMING.includes(nameOf(node.name))) {
    const value = isNode(node.value) ? node.value : undefined
    const held =
      value?.type === 'JSXExpressionContainer' && isNode(value.expression)
        ? value.expression
        : value
    add(found.labels, textsOf(held))
  }
  if (
    node.type === 'Property' &&
    file.startsWith('apps/web/') &&
    NAMED.includes(nameOf(node.key))
  ) {
    add(found.labels, textsOf(isNode(node.value) ? node.value : undefined))
  }
  if (node.type === 'CallExpression' && isNode(node.callee)) {
    const [what] = nodesOf(node.arguments)
    if (REPORTED.includes(nameOf(node.callee.property))) {
      add(found.reported, textsOf(what))
    }
  }
  let isStep = isInStep
  if (node.type === 'JSXElement') {
    const opening = isNode(node.openingElement)
      ? node.openingElement
      : undefined
    const element = nameOf(opening?.name)
    // An element of the page itself, which a `title` gives a tooltip.
    const hasTooltip =
      /^[a-z]/.test(element) &&
      nodesOf(opening?.attributes).some(
        (attribute) => nameOf(attribute.name) === 'title',
      )
    if (hasTooltip) found.tooltips.push({ file, text: element })
    if (element === 'ol') isStep = true
    const words = wordsIn(node)
    if (words && LABELLED.includes(element)) add(found.labels, [words])
    else if (words) add(isStep ? found.steps : found.sentences, [words])
  }
  const text = node.type === 'JSXText' ? undefined : textOf(node)
  if (text !== undefined) {
    // A sentence starts with a capital, a quote, or a value, and ends with a
    // full stop, a question mark, or an ellipsis.
    if (/^[\p{Lu}“…].* .*[.?…]$/su.test(text.trim())) {
      const sentence = text.replaceAll(/\s+/g, ' ').trim()
      add(isStep ? found.steps : found.sentences, [sentence])
    }
    return
  }
  for (const value of Object.values(node)) {
    for (const child of nodesOf(value)) collect(child, file, found, isStep)
  }
}

type Found = Record<
  'labels' | 'sentences' | 'steps' | 'reported' | 'tooltips',
  Shown[]
>

// Every label, sentence, step, and reported line in the source of the app
// and of what it shows from the packages, and every element that is given a
// tooltip of the browser's.
export async function shownWords(): Promise<Found> {
  const found: Found = {
    labels: [],
    sentences: [],
    steps: [],
    reported: [],
    tooltips: [],
  }
  for await (const file of glob('{apps/web,packages/*}/src/**/*.{ts,tsx}', {
    cwd: ROOT,
  })) {
    const source = await readFile(ROOT + file, 'utf8')
    const { program } = parseSync(file, source)
    for (const node of nodesOf(program.body)) collect(node, file, found)
  }
  return found
}
