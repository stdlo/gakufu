import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { BUILD_NAME } from './buildName.ts'
import { useTried } from './features.ts'
import { Fold } from './Fold.tsx'
import { Icon } from './icons.tsx'
import { loadEveryLook, LOOKS, type SheerKind } from './looks.ts'
import { Measure } from './Measure.tsx'
import { NewsMark } from './NewsMark.tsx'
import { SyncLine } from './Place.tsx'
import { Opener } from './Popover.tsx'
import { RefreshLine } from './RefreshLine.tsx'
import { RoundLabel } from './RoundLabel.tsx'
import { Choice, Switch } from './Setting.tsx'
import {
  CHOICES,
  chooseSetting,
  dressedAs,
  ofTheScore,
  useSettings,
  type Settings,
} from './settings.ts'
import { SourceLink } from './SourceLink.tsx'

const THEME_NAMES: Record<Settings['theme'], string> = {
  system: 'Auto',
  light: 'Light',
  dark: 'Dark',
}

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

// How a finger changes the score, for whoever is offered the circle.
const OF_TOUCH = [
  { key: 'circle', on: 'on', off: 'off', label: 'Circle menu' },
  {
    key: 'thumb',
    on: 'left',
    off: 'right',
    label: 'Its button on the left',
  },
] as const

type Pictured = 'look' | 'darkScore' | 'accent' | 'paper'

// How a mouse does, for the same.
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

// The two kinds of the see-through look, beside its picture while it is worn.
// They keep their room while another look is, so that no choice of a look
// moves what is under them.
function SheerKinds({ settings }: { settings: Settings }) {
  return (
    <div
      className="segmented kinds"
      role="radiogroup"
      aria-label="Kind"
      data-away={settings.look !== 'sheer' || undefined}
    >
      {CHOICES.sheer.map((kind) => (
        <label key={kind} data-setting="sheer">
          <input
            type="radio"
            name="sheer"
            checked={settings.sheer === kind}
            onChange={() => chooseSetting('sheer', kind)}
          />
          <span>{SHEER_NAMES[kind]}</span>
        </label>
      ))}
    </div>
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
function hasThemes({ look }: Settings): boolean {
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
      isOff={key === 'thumb' && props.settings.circle === 'off'}
      onTurn={(isOn) => chooseSetting(key, isOn ? on : off)}
    />
  ))
}

// What the app itself is, a row each: its build, which opens what changed, the
// way to its source, and the licences of what is in it.
function AboutRows() {
  return (
    <fieldset className="settings about">
      <legend>Gakufu</legend>
      <Opener popover="changelog" className="setting build">
        <span>
          Build {BUILD_NAME} <NewsMark />
        </span>
        <span className="detail">What changed</span>
        <Icon name="fold" />
      </Opener>
      <SourceLink />
      <a className="setting" href="licences.txt" target="_blank">
        <span>Licences</span>
        <Icon name="leaves" />
      </a>
    </fieldset>
  )
}

// How Gakufu looks and works on this device, whatever is open, as rows: the
// looks as pictures, then light or dark and the size of the music, what is
// drawn on every score, and syncing; folded, what few people change, which is
// the colour, the paper, and the score of a dark page, and the few things about
// the keys and a finger, each for whoever has those; and last what the app
// itself is. The pictures of the looks have every look's stylesheet fetched, so
// that waits until they are in sight.
export function AppOptions({ isInSight }: { isInSight: boolean }) {
  const settings = useSettings()
  const isCircleOffered = useTried('circleMenu')
  const [hasLooks, setHasLooks] = useState(false)
  useEffect(() => {
    if (!isInSight) return
    void loadEveryLook(settings.sheer).then(
      () => setHasLooks(true),
      () => undefined,
    )
  }, [isInSight, settings.sheer])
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
        beside={<SheerKinds settings={settings} />}
      />
      <div className="settings">
        <div className="by-look">
          <div hidden={!hasThemes(settings)}>
            <Choice
              name="Light or dark"
              setting="theme"
              answers={CHOICES.theme}
              chosen={settings.theme}
              names={THEME_NAMES}
              onChoose={(theme) => chooseSetting('theme', theme)}
            />
          </div>
          {settings.look === 'riso' && (
            <Switch
              setting="riso"
              name="Simpler print"
              isOn={settings.riso === 'simple'}
              onTurn={(isOn) => chooseSetting('riso', isOn ? 'simple' : 'full')}
            />
          )}
        </div>
        <Choice
          name="Music size"
          setting="scoreSize"
          answers={CHOICES.scoreSize}
          chosen={settings.scoreSize}
          names={SIZE_NAMES}
          onChoose={(size) => chooseSetting('scoreSize', size)}
        />
      </div>
      <fieldset className="settings">
        <legend>On every score</legend>
        <Switches settings={settings} of={ON_THE_SCORE} />
      </fieldset>
      <fieldset className="settings syncing">
        <legend>Syncing</legend>
        <div className="last-line">
          <div className="up-to-date">
            <SyncLine />
            <RefreshLine />
          </div>
          <RoundLabel />
        </div>
      </fieldset>
      <div className="settings">
        <Fold name="Colour and paper">
          <Pictures
            setting="accent"
            choices={CHOICES.accent}
            chosen={settings.accent}
            label="Colour"
            names={ACCENT_NAMES}
            picture={(accent) => (
              <span
                className="swatch"
                {...dressedAs({ ...settings, accent })}
              />
            )}
          />
          <PaperPictures settings={settings} />
          <DarkScorePictures settings={settings} />
        </Fold>
        <Fold name="Keys and mouse" className="for-keys">
          <Switches settings={settings} of={OF_THE_KEYS} />
          {isCircleOffered && (
            <Switches settings={settings} of={OF_THE_MOUSE} />
          )}
        </Fold>
        {isCircleOffered && (
          <Fold name="Touch" className="for-touch">
            <Switches settings={settings} of={OF_TOUCH} />
          </Fold>
        )}
      </div>
      <AboutRows />
    </>
  )
}
