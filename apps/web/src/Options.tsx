import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { BUILD_NAME } from './buildName.ts'
import { Changelog } from './Changelog.tsx'
import { loadEveryLook, LOOKS } from './looks.ts'
import { Measure } from './Measure.tsx'
import { NewsMark } from './NewsMark.tsx'
import { Place, SyncLine } from './Place.tsx'
import { Opener, Popover } from './Popover.tsx'
import { RoundLabel } from './RoundLabel.tsx'
import {
  CHOICES,
  chooseSetting,
  dressedAs,
  ofTheScore,
  SCORE_SCALE,
  useSettings,
  type Settings,
} from './settings.ts'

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

// What is drawn or not, each a switch.
const SHOWN = [
  { key: 'measureNumbers', label: 'Measure numbers' },
  { key: 'octaveMarks', label: 'Small 8 on the clef' },
  { key: 'hints', label: 'Key hints' },
] as const

// Ways of working that are being tried, each a switch between two: what it
// does on, and what is done with it off. One is for the keys or for a finger,
// and waits for that.
const TRIED = [
  {
    of: 'for-touch',
    key: 'circle',
    on: 'on',
    off: 'off',
    label: 'Circle menu',
  },
  {
    of: 'for-touch',
    key: 'thumb',
    on: 'left',
    off: 'right',
    label: 'Its button on the left',
  },
  {
    of: 'for-keys',
    key: 'chordKeys',
    on: 'staff',
    off: 'own',
    label: 'J K through a chord',
  },
  {
    of: 'for-keys',
    key: 'arrows',
    on: 'letters',
    off: 'notation',
    label: 'Arrows as H J K L',
  },
] as const

type Pictured =
  | 'look'
  | 'theme'
  | 'darkScore'
  | 'accent'
  | 'paper'
  | 'scoreSize'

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
}) {
  const { setting, names } = props
  return (
    <fieldset data-setting={setting} hidden={props.hidden}>
      <legend>{props.label}</legend>
      <div className="pictures">
        {props.choices.map((choice) => (
          <label key={choice} title={names[choice]}>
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
      </div>
    </fieldset>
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

function ThemePictures({ settings }: OfSettings) {
  return (
    <Pictures
      setting="theme"
      choices={CHOICES.theme}
      chosen={settings.theme}
      label="Light or dark"
      names={THEME_NAMES}
      hidden={!hasThemes(settings)}
      picture={(theme) =>
        theme === 'system' ? (
          <span className="ground both">
            <span {...dressedAs({ ...settings, theme: 'light' })} />
            <span {...dressedAs({ ...settings, theme: 'dark' })} />
          </span>
        ) : (
          <span className="ground">
            <span {...dressedAs({ ...settings, theme })} />
          </span>
        )
      }
    />
  )
}

function DarkScorePictures({ settings }: OfSettings) {
  return (
    <Pictures
      setting="darkScore"
      choices={CHOICES.darkScore}
      chosen={settings.darkScore}
      label="Score when dark"
      names={DARK_SCORE_NAMES}
      hidden={!hasThemes(settings) || settings.theme === 'light'}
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

// What is set once and left, folded: the rest of how the score is drawn, how
// the keys work, which build this is, and the licences of what is in it.
function SetOnce({ settings }: OfSettings) {
  return (
    <details
      onToggle={({ currentTarget }) =>
        currentTarget.scrollIntoView({ block: 'nearest' })
      }
    >
      <summary>
        More <NewsMark />
      </summary>
      <div className="set-once">
        <div className="pair">
          <PaperPictures settings={settings} />
          <DarkScorePictures settings={settings} />
        </div>
        <fieldset>
          <legend>Shown</legend>
          <div className="checks">
            {SHOWN.map(({ key, label }) => (
              <label
                key={key}
                className={key === 'hints' ? 'check for-keys' : 'check'}
                data-setting={key}
              >
                <input
                  type="checkbox"
                  checked={settings[key] === 'shown'}
                  onChange={(event) =>
                    chooseSetting(
                      key,
                      event.target.checked ? 'shown' : 'hidden',
                    )
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Being tried</legend>
          <div className="checks">
            {TRIED.map(({ of, key, on, off, label }) => (
              <label key={key} className={`check ${of}`} data-setting={key}>
                <input
                  type="checkbox"
                  checked={settings[key] === on}
                  disabled={key === 'thumb' && settings.circle === 'off'}
                  onChange={(event) =>
                    chooseSetting(key, event.target.checked ? on : off)
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="detail">
          <span className="build">
            Gakufu,{' '}
            <Opener popover="changelog" title="What changed">
              build {BUILD_NAME} <NewsMark />
            </Opener>
          </span>
          <a href="licences.txt" target="_blank">
            Licences
          </a>
        </div>
      </div>
    </details>
  )
}

// How the app looks, each choice a picture of what it gives, then syncing in
// one line, and all the other settings folded under it. It is made when
// Options is first opened, which is when the pictures of the looks have every
// look's stylesheet fetched.
function Choices() {
  const settings = useSettings()
  const [hasLooks, setHasLooks] = useState(false)
  useEffect(() => {
    void loadEveryLook().then(
      () => setHasLooks(true),
      () => undefined,
    )
  }, [])
  return (
    <>
      <Pictures
        setting="look"
        choices={CHOICES.look}
        chosen={settings.look}
        label="Look"
        names={{
          label: LOOKS.label.name,
          plain: LOOKS.plain.name,
          treatise: LOOKS.treatise.name,
          riso: LOOKS.riso.name,
        }}
        picture={(look) =>
          hasLooks || look === settings.look ? (
            <Miniature settings={{ ...settings, look }} />
          ) : (
            <span className="miniature" />
          )
        }
      />
      <div className="pair">
        <div className="by-look">
          <ThemePictures settings={settings} />
          {settings.look === 'riso' && (
            <label className="check" data-setting="riso">
              <input
                type="checkbox"
                checked={settings.riso === 'simple'}
                onChange={(event) =>
                  chooseSetting(
                    'riso',
                    event.target.checked ? 'simple' : 'full',
                  )
                }
              />
              <span>Simpler print</span>
            </label>
          )}
        </div>
        <Pictures
          setting="scoreSize"
          choices={CHOICES.scoreSize}
          chosen={settings.scoreSize}
          label="Music size"
          names={SIZE_NAMES}
          picture={(size) => <Measure scale={SCORE_SCALE[size]} />}
        />
      </div>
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
      <div className="last-line">
        <SyncLine />
        <RoundLabel />
      </div>
      <SetOnce settings={settings} />
    </>
  )
}

// The app's own options: how Gakufu looks and works on this device,
// whatever score is open. A choice shows on the page behind at once. It
// opens from an Options button.
export function Options(props: {
  standsUnder?: string
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  return (
    <>
      <Popover
        id="options"
        title="Options"
        standsUnder={props.standsUnder}
        refusal={props.refusal}
        onOpen={props.onOpen}
        onClose={props.onClose}
      >
        <Choices />
      </Popover>
      <Changelog />
      <Place standsUnder={props.standsUnder} />
    </>
  )
}
