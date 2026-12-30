// The tuning panel, which `pnpm tune` puts over the app: DialKit's controls on
// the stylesheets' own variables, for the look and the ground the page has on.

import {
  createDialKit,
  createDialRoot,
  DialStore,
  type DialConfig,
  type DialKitController,
} from 'dialkit/vanilla'
// Once for the page, where DialKit lays the versions out side by side, and
// once for the panel, which the page's own rules for a button can't reach.
import 'dialkit/vanilla/styles.css'
import './versions.css'
import styles from 'dialkit/vanilla/styles.css?inline'
import { LOOK_NAMES, LOOKS, type LookName } from '../src/looks.ts'
import { GROUPS, type Ground } from './controls.ts'
import { fromCss, offeredIn, toCss, wear, type Offered } from './page.ts'
import panelStyles from './panel.css?inline'
import { loadChoices, saveChoices, type Choice } from './tuned.ts'

const KEEP = 'Keep this'
const PUT_BACK = 'Put everything back'
// How long the button says what came of it.
const SAID_FOR = 4000

const root = document.documentElement
// DialKit's own part of the page, which the page's rules can't reach.
const shadow = document.createElement('div').attachShadow({ mode: 'open' })
let choices = loadChoices()

// The panel that is up, and what each ground of its look offers, since the
// score's sheet may be light on a dark page.
let up:
  | {
      look: LookName
      ground: Ground
      offered: Record<Ground, Offered[]>
      panel: DialKitController<DialConfig>
      stop: () => void
    }
  | undefined

const pathOf = ({ group, control }: Offered) => `${group}.${control.name}`

function groundOf({ control }: Offered, ground: Ground): Choice['on'] {
  const isColour = control.kind === 'colour' || control.kind === 'shadow'
  return isColour ? ground : 'light and dark'
}

// Whether a choice was made over this value. One made over another, as that
// of another accent in Options, waits until the page has that again.
function isOver(
  choice: Choice,
  look: LookName,
  ground: Ground,
  one: Offered,
): boolean {
  return (
    choice.look === look &&
    choice.on === groundOf(one, ground) &&
    choice.property === one.control.property &&
    choice.was === one.was
  )
}

function dialFor({ control, value }: Offered): DialConfig[string] {
  switch (control.kind) {
    case 'number':
      return [Number(value), control.from, control.to, control.step]
    case 'shadow':
      return [Number(value), 0, 0.8, 0.01]
    case 'colour':
      return { type: 'color', default: String(value), allowGradient: false }
    case 'capitals':
      return {
        type: 'select',
        options: [
          { value: 'none', label: 'As written' },
          { value: 'uppercase', label: 'CAPITALS' },
          { value: 'lowercase', label: 'small letters' },
        ],
        default: String(value),
      }
  }
}

// The groups that are open, which stay so from one panel to the next.
let openGroups: readonly string[] = ['Space']

function noteOpenGroups(): void {
  openGroups = [...shadow.querySelectorAll('[aria-expanded=true]')].map(
    (heading) => heading.getAttribute('aria-label') ?? '',
  )
}

function configOf(offered: Offered[], keep = KEEP): DialConfig {
  const config: DialConfig = {
    [KEEP]: { type: 'action', label: keep },
    [PUT_BACK]: { type: 'action', label: PUT_BACK },
  }
  for (const group of GROUPS) {
    const controls = offered.filter((one) => one.group === group)
    if (controls.length === 0) continue
    config[group] = {
      _collapsed: !openGroups.includes(group),
      ...Object.fromEntries(
        controls.map((one) => [one.control.name, dialFor(one)]),
      ),
    }
  }
  return config
}

function setChoices(next: Choice[]): void {
  choices = next
  saveChoices(choices)
}

// Puts on the page what is chosen for the look.
function wearChoices(): void {
  if (!up) return
  const { look, offered } = up
  const chosenOn = (ground: Ground) =>
    choices.filter((choice) =>
      offered[ground].some((one) => isOver(choice, look, ground, one)),
    )
  wear(look, { light: chosenOn('light'), dark: chosenOn('dark') })
}

// Takes what the panel stands at as what is chosen.
function takeFromPanel(): void {
  if (!up) return
  const { look, ground, panel } = up
  const offered = up.offered[ground]
  const { accent, paper } = root.dataset
  const values = DialStore.getValues(panel.id)
  const others = choices.filter(
    (choice) => !offered.some((one) => isOver(choice, look, ground, one)),
  )
  const chosen = offered.flatMap((one): Choice[] => {
    const { control, was, value } = one
    const now = values[pathOf(one)]
    if ((typeof now !== 'string' && typeof now !== 'number') || now === value) {
      return []
    }
    const on = groundOf(one, ground)
    return [
      {
        look,
        on,
        name: control.name,
        property: control.property,
        was,
        now: toCss(control, now),
        ...(on === ground && { accent, paper }),
      },
    ]
  })
  setChoices([...others, ...chosen])
  wearChoices()
}

// Forgets the choices over a value that the stylesheets have no more: they
// took it, or have changed since. A colour of another accent or paper is not
// on the page to be compared.
function forgetOutdated(
  look: LookName,
  ground: Ground,
  offered: Offered[],
): void {
  const { accent, paper } = root.dataset
  setChoices(
    choices.filter(
      (choice) =>
        choice.look !== look ||
        (choice.on !== ground && choice.on !== 'light and dark') ||
        (choice.accent ?? accent) !== accent ||
        (choice.paper ?? paper) !== paper ||
        offered.some((one) => isOver(choice, look, ground, one)),
    ),
  )
}

// Has the panel stand at what is chosen. A version that is saved in it is
// left as it is where nothing is.
function giveToPanel(): void {
  if (!up) return
  const { look, ground, panel } = up
  const standing = DialStore.getValues(panel.id)
  const wanted = up.offered[ground].map((one) => {
    const choice = choices.find((each) => isOver(each, look, ground, one))
    const value = choice ? fromCss(one.control, choice.now) : one.value
    return { path: pathOf(one), value, isChosen: choice !== undefined }
  })
  if (wanted.every(({ path, value }) => standing[path] === value)) return
  if (!wanted.some(({ isChosen }) => isChosen)) panel.resetValues()
  else {
    DialStore.updateValues(
      panel.id,
      Object.fromEntries(wanted.map(({ path, value }) => [path, value])),
    )
  }
}

// Has the panel be that of what the page wears, whenever that changes.
function follow(): void {
  const look = LOOK_NAMES.find((name) => name === root.dataset.look)
  // The page wears none yet.
  if (!look) return
  const ground = root.hasAttribute('data-dark') ? 'dark' : 'light'
  const offered = {
    light: offeredIn(look, 'light'),
    dark: offeredIn(look, 'dark'),
  }
  forgetOutdated(look, ground, offered[ground])
  if (up) noteOpenGroups()
  const config = configOf(offered[ground])
  up?.stop()
  let panel = up?.panel
  if (panel && up?.look === look && up.ground === ground) {
    panel.updateConfig(config)
  } else {
    panel?.destroy()
    const id = `${look}-${ground}`
    const { name, ground: only } = LOOKS[look]
    panel = createDialKit(
      only === 'either' ? `${name}, ${ground}` : name,
      config,
      {
        id,
        persist: { key: `gakufu.tuning.${id}` },
        onAction,
      },
    )
  }
  up = { look, ground, offered, panel, stop: () => undefined }
  giveToPanel()
  up.stop = panel.subscribe(takeFromPanel)
}

let saying: ReturnType<typeof setTimeout> | undefined

// Says on the button what came of it, and then its name again.
function say(words: string): void {
  clearTimeout(saying)
  if (up) up.panel.updateConfig(configOf(up.offered[up.ground], words))
  if (words !== KEEP) saying = setTimeout(() => say(KEEP), SAID_FOR)
}

function onAction(action: string): void {
  if (action === KEEP) {
    say('Not kept: is `pnpm tune` still running?')
    import.meta.hot?.send(
      'gakufu:keep',
      Object.groupBy(choices, ({ look, on }) => `${look}, ${on}`),
    )
  }
  if (action === PUT_BACK) {
    setChoices([])
    up?.panel.resetValues()
  }
}

import.meta.hot?.on('gakufu:kept', () => say('Kept in tuned.json'))

// Puts the empty panel up, out of the reach of the app's keys, and out of the
// pictures DialKit takes of the page.
function mount(): void {
  const { host } = shadow
  host.toggleAttribute('data-dialkit-ignore', true)
  host.addEventListener('keydown', (event) => event.stopPropagation())
  const sheet = document.createElement('style')
  sheet.textContent = styles + panelStyles
  const target = document.createElement('div')
  shadow.append(sheet, target)
  document.body.append(host)
  createDialRoot({ target, position: 'bottom-right' })
}

mount()
new MutationObserver(follow).observe(root, {
  attributeFilter: ['data-look', 'data-dark', 'data-accent', 'data-paper'],
})
follow()
