// The stylesheets' variables as the page has them, and what is chosen put
// over them.

import type { LookName } from '../src/looks.ts'
import {
  CONTROLS,
  GROUPS,
  isOffered,
  type Control,
  type Ground,
  type Group,
} from './controls.ts'
import type { Choice } from './tuned.ts'

export type Value = string | number

// A control of a look, with what the stylesheets give it: as they have it
// written, and as the panel shows it.
export type Offered = {
  group: Group
  control: Control
  was: string
  value: Value
}

const root = document.documentElement
const overrides = document.createElement('style')
document.head.append(overrides)

// A colour as #rrggbb, which is how DialKit has one, from how the browser
// gives it: `rgb(1, 2, 3)`, or `color(srgb 0.1 0.2 0.3)` for a mixed one.
function hexOf(colour: string): string {
  const scale = colour.startsWith('color(') ? 255 : 1
  const parts = colour.match(/[\d.]+(e-\d+)?/g) ?? []
  const hex = parts
    .slice(0, 3)
    .map((part) => Math.round(Number(part) * scale).toString(16))
  return `#${hex.map((part) => part.padStart(2, '0')).join('')}`
}

// How dark a shadow is, from the end of `rgb(0 0 0 / 0.25)`.
function strengthOf(shadow: string): number {
  return Number(/([\d.]+)\)$/.exec(shadow)?.[1] ?? 0)
}

// What a variable comes to on an element, worked out by the browser.
function valueOn(element: HTMLElement, control: Control): Value {
  const { style } = element
  const computed = getComputedStyle(element)
  const variable = `var(${control.property})`
  if (control.kind === 'capitals') {
    style.textTransform = variable
    return computed.textTransform
  }
  if (control.kind !== 'number') {
    style.color = variable
    const { color } = computed
    return control.kind === 'colour' ? hexOf(color) : strengthOf(color)
  }
  if (control.unit === '') {
    return onStep(
      Number(computed.getPropertyValue(control.property)),
      control.step,
    )
  }
  if (control.unit === 'em') {
    style.letterSpacing = variable
    // With none it is `normal`.
    const spacing = Number.parseFloat(computed.letterSpacing) || 0
    return onStep(spacing / Number.parseFloat(computed.fontSize), control.step)
  }
  // A browser rounds a width to a part of a pixel, so it is that of a hundred.
  style.width = `calc(100 * ${variable})`
  const unit =
    control.unit === 'rem'
      ? Number.parseFloat(getComputedStyle(root).fontSize)
      : 1
  return onStep(Number.parseFloat(computed.width) / 100 / unit, control.step)
}

// The slider's step nearest a value, where its control can stand.
function onStep(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(4))
}

// Every control of a look on one ground, read with nothing tuned from an
// element that is dressed as the page would be.
export function offeredIn(look: LookName, ground: Ground): Offered[] {
  const element = document.createElement('div')
  const { accent, paper } = root.dataset
  Object.assign(element.dataset, { look, accent, paper })
  element.toggleAttribute('data-dark', ground === 'dark')
  element.style.position = 'absolute'
  document.body.append(element)
  overrides.disabled = true
  const offered = GROUPS.flatMap((group) =>
    CONTROLS[group]
      .filter((control) => isOffered(control, look, ground))
      .map((control) => ({
        group,
        control,
        was: getComputedStyle(element)
          .getPropertyValue(control.property)
          .trim(),
        value: valueOn(element, control),
      })),
  )
  overrides.disabled = false
  element.remove()
  return offered
}

// A value of the panel as a stylesheet has it, and back.
export function toCss(control: Control, value: Value): string {
  if (control.kind === 'number') return `${value}${control.unit}`
  if (control.kind === 'shadow') return `rgb(0 0 0 / ${value})`
  return String(value)
}

export function fromCss(control: Control, css: string): Value {
  if (control.kind === 'number') return Number.parseFloat(css)
  if (control.kind === 'shadow') return strengthOf(css)
  return css
}

// Puts what is chosen for each ground of a look over the page's own variables,
// and over those of the score's sheet, which is dressed for itself. Paper is
// printed as the looks have it.
export function wear(
  look: LookName,
  chosen: Record<Ground, readonly Choice[]>,
): void {
  const rules = (['light', 'dark'] as const).map((ground) => {
    const dark = ground === 'dark' ? '[data-dark]' : ':not([data-dark])'
    const declarations = chosen[ground].map(
      ({ property, now }) => `${property}: ${now} !important;`,
    )
    return `:is(:root, .page)[data-look='${look}']${dark} {
      ${declarations.join('\n')}
    }`
  })
  overrides.textContent = `@media screen { ${rules.join('\n')} }`
}
