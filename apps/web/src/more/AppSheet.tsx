// What the app itself has in the sheet at the top right: its own page, and the
// one that it goes on to, which are the same whatever is open.

import type { ReactNode } from 'react'
import { BUILD_NAME } from '../buildName.ts'
import { Changelog } from '../Changelog.tsx'
import { found } from '../finding.ts'
import { Icon } from '../icons.tsx'
import { NewsMark } from '../NewsMark.tsx'
import { Place, SyncLine } from '../Place.tsx'
import { usePointer } from '../pointer.ts'
import { Opener } from '../Popover.tsx'
import { RefreshLine } from '../RefreshLine.tsx'
import { Choice } from '../Setting.tsx'
import {
  CHOICES,
  chooseSetting,
  useSettings,
  type Settings,
} from '../settings.ts'
import { SourceLink } from '../SourceLink.tsx'
import { APP_PAGES, GAKUFU, LOOK } from './appPages.ts'
import { Finder } from './Finder.tsx'
import { hasThemes, Look, lookInWords } from './Look.tsx'
import { Onward } from './rows.tsx'
import { MORE, Sheet, showMore, type Page } from './Sheet.tsx'

const THEME_NAMES: Record<Settings['theme'], string> = {
  system: 'Auto',
  light: 'Light',
  dark: 'Dark',
}

// The few things of the app that are in sight, a row each: how it looks, light or
// dark, syncing, and last what the app itself is.
function AppPage() {
  const settings = useSettings()
  const isByTouch = usePointer() === 'touch'
  return (
    <div className="settings">
      <Onward page={LOOK} detail={lookInWords(settings)} />
      {hasThemes(settings) && (
        <Choice
          name="Light or dark"
          setting="theme"
          answers={CHOICES.theme}
          chosen={settings.theme}
          names={THEME_NAMES}
          onChoose={(theme) => chooseSetting('theme', theme)}
        />
      )}
      <SyncLine />
      <RefreshLine />
      {/* A mouse has it on every bar. */}
      {isByTouch && (
        <Opener popover="help" className="setting">
          <span>Help</span>
          <Icon name="opensOn" />
        </Opener>
      )}
      <Opener popover="changelog" className="setting">
        <span>
          What’s new <NewsMark />
        </span>
        <span className="detail">Build {BUILD_NAME}</span>
        <Icon name="opensOn" />
      </Opener>
      <SourceLink />
      <a className="setting" href="licences.txt" target="_blank">
        <span>Licences</span>
        <Icon name="leaves" />
      </a>
    </div>
  )
}

const LOOK_PAGE: Page = { name: LOOK, holds: <Look /> }

// What the app's own rows open over the page.
function OfTheApp() {
  return (
    <>
      <Changelog />
      <Place standsUnder={MORE} />
    </>
  )
}

// The sheet about what is open, whose last row goes on to the app's page.
export function MoreAbout(props: {
  title: string
  beside?: ReactNode
  pages: Page[]
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
  children: ReactNode
}) {
  return (
    <>
      <Sheet
        {...props}
        id={MORE}
        pages={[
          ...props.pages,
          { name: GAKUFU, holds: <AppPage /> },
          LOOK_PAGE,
        ]}
      >
        {props.children}
      </Sheet>
      <OfTheApp />
    </>
  )
}

export function AppRow() {
  return <Onward page={GAKUFU} isApart />
}

// The same sheet where nothing is open: the app's page is its first.
export function AppSheet(props: {
  refusal?: ReactNode
  onOpen?: () => void
  onClose?: () => void
}) {
  return (
    <>
      <Sheet {...props} id={MORE} title={GAKUFU} pages={[LOOK_PAGE]}>
        <Finder
          find={(text) =>
            found(APP_PAGES, text).map((thing) => ({
              thing,
              row: { title: thing.title },
            }))
          }
          onRun={({ way }) => showMore(...way.slice(1))}
        >
          <AppPage />
        </Finder>
      </Sheet>
      <OfTheApp />
    </>
  )
}
