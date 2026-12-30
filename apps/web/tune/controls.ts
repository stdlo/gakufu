// What the tuning panel has a control for: variables of the stylesheets, in
// the panel's groups and by names in plain words. Their values are read from
// the page. One that follows from another in a look, as Treatise's desk does
// from its paper, or that shows nothing there, is left out of that look.

import type { LookName } from '../src/looks.ts'

export type Ground = 'light' | 'dark'

export type Control = {
  // Its name in the panel, without a full stop, which DialKit parts a path at.
  name: string
  property: `--${string}`
  // The looks it is offered in: every one, unless it says.
  looks?: readonly LookName[]
  // The ground it is offered on: both, unless it says.
  ground?: Ground
} & (
  | {
      kind: 'number'
      unit: '' | 'px' | 'rem' | 'em'
      from: number
      to: number
      step: number
    }
  | { kind: 'colour' }
  // How dark a black shadow is.
  | { kind: 'shadow' }
  | { kind: 'capitals' }
)

export const GROUPS = [
  'Space',
  'Corners and lines',
  'Letters',
  'Colours',
  'Round label',
] as const

export type Group = (typeof GROUPS)[number]

// A number with its unit, and the range that keeps the page usable.
function numbersIn<Unit extends '' | 'px' | 'rem' | 'em'>(unit: Unit) {
  return (from: number, to: number, step: number) =>
    ({ kind: 'number', unit, from, to, step }) as const
}

const px = numbersIn('px')
const rem = numbersIn('rem')
const em = numbersIn('em')
const share = numbersIn('')

export const CONTROLS: Record<Group, readonly Control[]> = {
  Space: [
    {
      name: 'Room around things',
      property: '--room',
      ...share(0.3, 1.6, 0.05),
    },
    {
      name: 'Gaps on the bars',
      property: '--space-6',
      ...px(0, 16, 1),
    },
    {
      name: 'Height of buttons',
      property: '--control',
      ...rem(1.6, 3.2, 0.05),
    },
  ],
  'Corners and lines': [
    {
      name: 'Corners of buttons',
      property: '--round',
      looks: ['label', 'plain', 'treatise'],
      ...px(0, 20, 1),
    },
    {
      name: 'Corners of fields',
      property: '--round',
      looks: ['riso'],
      ...px(0, 20, 1),
    },
    {
      name: 'Corners of cards',
      property: '--round-large',
      looks: ['label', 'plain', 'riso'],
      ...px(0, 32, 1),
    },
    {
      name: 'Corners of the page',
      property: '--round-small',
      looks: ['label', 'plain', 'riso'],
      ...px(0, 16, 1),
    },
    {
      name: 'Thin lines',
      property: '--line',
      ...px(0, 4, 0.5),
    },
    {
      name: 'Heavy line',
      property: '--label-rule',
      looks: ['label'],
      ...px(0, 10, 0.5),
    },
    {
      name: 'Heavy line',
      property: '--treatise-line',
      looks: ['treatise'],
      ...px(1, 14, 0.5),
    },
    {
      name: 'Lines under buttons',
      property: '--treatise-rule',
      looks: ['treatise'],
      ...px(0, 8, 0.5),
    },
    {
      name: 'Lines of ink on the bars',
      property: '--riso-rule',
      looks: ['riso'],
      ...px(0, 8, 0.5),
    },
    {
      name: 'Slip of the second ink',
      property: '--riso-slip',
      looks: ['riso'],
      ...px(0, 8, 0.5),
    },
  ],
  Letters: [
    {
      name: 'Size of small print',
      property: '--text-label',
      ...rem(0.6, 1.2, 0.01),
    },
    {
      name: 'Spacing of small print',
      property: '--small-spacing',
      ...em(-0.05, 0.3, 0.01),
    },
    {
      name: 'Capitals in small print',
      property: '--small-case',
      kind: 'capitals',
    },
    {
      name: 'Size of explanations',
      property: '--text-small',
      ...rem(0.7, 1.2, 0.01),
    },
    {
      name: 'Title on the page',
      property: '--text-title',
      looks: ['label', 'plain'],
      ...rem(1.2, 3.6, 0.1),
    },
  ],
  Colours: [
    {
      name: 'Desk',
      property: '--desk',
      looks: ['label', 'plain', 'riso'],
      kind: 'colour',
    },
    {
      name: 'Paper and buttons',
      property: '--paper',
      looks: ['label', 'plain', 'riso'],
      kind: 'colour',
    },
    {
      name: 'Page',
      property: '--paper',
      looks: ['treatise'],
      kind: 'colour',
    },
    {
      name: 'Bars',
      property: '--chrome',
      looks: ['label', 'plain'],
      kind: 'colour',
    },
    { name: 'Ink', property: '--ink', kind: 'colour' },
    {
      name: 'Quiet words',
      property: '--soft',
      looks: ['label', 'plain', 'treatise'],
      kind: 'colour',
    },
    {
      name: 'Edges',
      property: '--edge',
      looks: ['label', 'plain'],
      kind: 'colour',
    },
    {
      name: 'First ink',
      property: '--riso-first',
      looks: ['riso'],
      kind: 'colour',
    },
    {
      name: 'Second ink',
      property: '--riso-second',
      looks: ['riso'],
      kind: 'colour',
    },
    { name: 'Accent', property: '--accent', kind: 'colour' },
    {
      name: 'Shadow under the page',
      property: '--shadow-far',
      looks: ['label', 'plain'],
      ground: 'light',
      kind: 'shadow',
    },
    {
      name: 'Shadow under what opens',
      property: '--shadow-over',
      looks: ['label', 'plain'],
      kind: 'shadow',
    },
  ],
  'Round label': [
    {
      name: 'Size of the label',
      property: '--sticker-most',
      looks: ['label', 'treatise', 'riso'],
      ...px(100, 260, 2),
    },
    {
      name: 'Print on the label',
      property: '--label-print',
      looks: ['label'],
      ...share(0.03, 0.08, 0.0005),
    },
    {
      name: 'Print on the label',
      property: '--treatise-print',
      looks: ['treatise'],
      ...rem(0.4, 1.1, 0.01),
    },
    {
      name: 'Print on the label',
      property: '--sticker-print',
      looks: ['riso'],
      ...rem(0.4, 1.1, 0.01),
    },
    {
      name: 'Colour of the label',
      property: '--label-ground',
      looks: ['label'],
      kind: 'colour',
    },
  ],
}

export function isOffered(
  control: Control,
  look: LookName,
  ground: Ground,
): boolean {
  const { looks, ground: only } = control
  return (!looks || looks.includes(look)) && (!only || only === ground)
}
