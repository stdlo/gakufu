import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { loadEveryLook, LOOKS, type SheerKind } from '../looks.ts'
import { Measure } from '../Measure.tsx'
import { Choice, Switch } from '../Setting.tsx'
import {
  CHOICES,
  chooseSetting,
  dressedAs,
  ofTheScore,
  useSettings,
  type Settings,
} from '../settings.ts'
import { NARROW, useWindowSize } from '../useWindowSize.ts'

const DARK_SCORE_NAMES: Record<Settings['darkScore'], string> = {
  dark: 'As the app',
  light: 'On its paper',
}

const ACCENT_NAMES: Record<Settings['accent'], string> = {
  vermilion: 'Vermilion',
  amber: 'Amber',
  teal: 'Teal',
  blue: 'Blue',
  violet: 'Violet',
  rose: 'Rose',
}

const PAPER_NAMES: Record<Settings['paper'], string> = {
  white: 'White',
  cream: 'Cream',
  grey: 'Grey',
}

const SIZE_NAMES: Record<Settings['scoreSize'], string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
}

// What is drawn on every score or not.
const ON_THE_SCORE = [
  {
    key: 'measureNumbers',
    on: 'shown',
    off: 'hidden',
    label: 'Measure numbers',
  },
  {
    key: 'octaveMarks',
    on: 'shown',
    off: 'hidden',
    label: 'Small 8 on the clef',
  },
] as const

// What the keys do, and whether they are named on the screen.
const OF_THE_KEYS = [
  { key: 'hints', on: 'shown', off: 'hidden', label: 'Key hints' },
  {
    key: 'chordKeys',
    on: 'staff',
    off: 'own',
    label: 'J K through a chord',
  },
  {
    key: 'arrows',
    on: 'letters',
    off: 'notation',
    label: 'Arrows as H J K L',
  },
  { key: 'redoKey', on: 'reload', off: 'own', label: 'Ctrl+R redoes' },
] as const

// Where a finger has the circle on a page wide enough for a side.
const OF_TOUCH = [
  {
    key: 'thumb',
    on: 'left',
    off: 'right',
    label: 'Circle on the left',
  },
] as const

type Pictured = 'look' | 'darkScore' | 'accent' | 'paper'

// What a mouse opens.
const OF_THE_MOUSE = [
  {
    key: 'rightClick',
    on: 'circle',
    off: 'menu',
    label: 'Right click opens the circle',
  },
] as const

// One setting: its name, and a picture of each of its choices to pick
// from. A choice's name comes before its picture, for a screen reader,
// and is drawn under it, or not at all where the picture says it.
function Pictures<Choice extends string>(props: {
  setting: Pictured
  label: string
  choices: readonly Choice[]
  chosen: Choice
  names: Record<Choice, string>
  picture: (choice: Choice) => ReactNode
  // Not offered in the look and the theme that are worn. Its room is kept.
  hidden?: boolean
  // What stands beside the pictures, in the room they leave.
  beside?: ReactNode
}) {
  const { setting, names } = props
  return (
    <fieldset data-setting={setting} hidden={props.hidden}>
      <legend>{props.label}</legend>
      <div className="pictures">
        {props.choices.map((choice) => (
          <label key={choice}>
            <input
              type="radio"
              name={setting}
              checked={props.chosen === choice}
              onChange={() => chooseSetting(setting, choice)}
            />
            <span className="name">{names[choice]}</span>
            {props.picture(choice)}
          </label>
        ))}
        {props.beside}
      </div>
    </fieldset>
  )
}

const SHEER_NAMES: Record<SheerKind, string> = {
  vellum: 'Vellum',
  glass: 'Glass',
}

// The name of the look that is worn, which is that of its kind where it has any.
export function lookInWords({ look, sheer }: Settings): string {
  return look === 'sheer' ? SHEER_NAMES[sheer] : LOOKS[look].name
}

const PRINT_NAMES: Record<Settings['riso'], string> = {
  full: 'Full',
  simple: 'Simple',
}

// The two kinds of a look that has kinds, one over the other.
function Kinds<Kind extends 'sheer' | 'riso'>(props: {
  setting: Kind
  label: string
  settings: Settings
  names: Record<Settings[Kind], string>
}) {
  const { setting, settings, names } = props
  const kinds: readonly Settings[Kind][] = CHOICES[setting]
  return (
    <div className="segmented kinds" role="radiogroup" aria-label={props.label}>
      {kinds.map((kind) => (
        <label key={kind} data-setting={setting}>
          <input
            type="radio"
            name={setting}
            checked={settings[setting] === kind}
            onChange={() => chooseSetting(setting, kind)}
          />
          <span>{names[kind]}</span>
        </label>
      ))}
    </div>
  )
}

// The kinds of the look that is worn, beside the pictures. Their room is kept
// while a look has none, so that no choice of a look moves what is under it.
function KindsWorn({ settings }: { settings: Settings }) {
  if (settings.look === 'sheer') {
    return (
      <Kinds
        setting="sheer"
        label="Kind"
        settings={settings}
        names={SHEER_NAMES}
      />
    )
  }
  return settings.look === 'riso' ? (
    <Kinds
      setting="riso"
      label="Print"
      settings={settings}
      names={PRINT_NAMES}
    />
  ) : (
    <div className="kinds" />
  )
}

// The app in small: its top bar with a pressed tool, the paper with two
// staves on its desk, and the status line with the mode's block. Each look
// draws it its own way.
function Miniature(props: { settings: Settings }) {
  return (
    <span className="miniature" {...dressedAs(props.settings)}>
      <span className="mini-bar">
        <i />
        <i className="pressed" />
        <i />
      </span>
      <span className="mini-desk">
        <span className="mini-paper">
          <i />
          <i />
        </span>
      </span>
      <span className="mini-foot">
        <i />
      </span>
    </span>
  )
}

type OfSettings = { settings: Settings }

function DarkScorePictures({ settings }: OfSettings) {
  return (
    <Pictures
      setting="darkScore"
      choices={CHOICES.darkScore}
      chosen={settings.darkScore}
      label="Score when dark"
      names={DARK_SCORE_NAMES}
      hidden={!hasThemes(settings)}
      picture={(darkScore) => (
        <span
          className="desk-of"
          {...dressedAs({ ...settings, theme: 'dark' })}
        >
          <span
            className="sheet-of"
            {...dressedAs(
              ofTheScore({ ...settings, theme: 'dark', darkScore }),
            )}
          >
            <Measure />
          </span>
        </span>
      )}
    />
  )
}

function PaperPictures({ settings }: OfSettings) {
  return (
    <Pictures
      setting="paper"
      choices={CHOICES.paper}
      chosen={settings.paper}
      label="Paper"
      names={PAPER_NAMES}
      picture={(paper) => (
        <span
          className="sheet-of"
          {...dressedAs(ofTheScore({ ...settings, paper }))}
        >
          <Measure />
        </span>
      )}
    />
  )
}

// Whether the look has a light and a dark page to choose from.
export function hasThemes({ look }: Settings): boolean {
  return LOOKS[look].ground === 'either'
}

// Settings that are each a switch between two, a row each.
function Switches(props: {
  settings: Settings
  of:
    | typeof ON_THE_SCORE
    | typeof OF_THE_KEYS
    | typeof OF_THE_MOUSE
    | typeof OF_TOUCH
}) {
  return props.of.map(({ key, on, off, label }) => (
    <Switch
      key={key}
      setting={key}
      name={label}
      isOn={props.settings[key] === on}
      onTurn={(isOn) => chooseSetting(key, isOn ? on : off)}
    />
  ))
}

// How Gakufu looks, and the few things about the keys, the mouse, and a finger
// that are set once, each for whoever has those: the looks as pictures, the
// colour, the paper, and the score of a dark page, the size of the music and what
// is drawn on every score. The pictures of the looks have every look's stylesheet
// fetched.
export function Look() {
  const settings = useSettings()
  const isWide = useWindowSize().width > NARROW
  const [hasLooks, setHasLooks] = useState(false)
  useEffect(() => {
    void loadEveryLook(settings.sheer).then(
      () => setHasLooks(true),
      () => undefined,
    )
  }, [settings.sheer])
  return (
    <>
      <Pictures
        setting="look"
        choices={CHOICES.look}
        chosen={settings.look}
        label="Look"
        names={{
          label: LOOKS.label.name,
          riso: LOOKS.riso.name,
          sheer: LOOKS.sheer.name,
          material: LOOKS.material.name,
        }}
        picture={(look) =>
          hasLooks || look === settings.look ? (
            <Miniature settings={{ ...settings, look }} />
          ) : (
            <span className="miniature" />
          )
        }
        beside={<KindsWorn settings={settings} />}
      />
      <Pictures
        setting="accent"
        choices={CHOICES.accent}
        chosen={settings.accent}
        label="Colour"
        names={ACCENT_NAMES}
        picture={(accent) => (
          <span className="swatch" {...dressedAs({ ...settings, accent })} />
        )}
      />
      <PaperPictures settings={settings} />
      <DarkScorePictures settings={settings} />
      <div className="settings">
        <Choice
          name="Music size"
          setting="scoreSize"
          answers={CHOICES.scoreSize}
          chosen={settings.scoreSize}
          names={SIZE_NAMES}
          onChoose={(size) => chooseSetting('scoreSize', size)}
        />
        <Switches settings={settings} of={ON_THE_SCORE} />
      </div>
      <fieldset className="settings for-keys">
        <legend>Keys and mouse</legend>
        <Switches settings={settings} of={OF_THE_KEYS} />
        <Switches settings={settings} of={OF_THE_MOUSE} />
      </fieldset>
      {isWide && (
        <fieldset className="settings for-touch">
          <legend>Touch</legend>
          <Switches settings={settings} of={OF_TOUCH} />
        </fieldset>
      )}
    </>
  )
}
