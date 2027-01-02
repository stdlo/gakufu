import { useId, useRef, useState } from 'react'
import {
  answersFound,
  choicesFound,
  choicesOf,
  isOn,
  isQuestion,
  pressed,
  typedName,
  type Choice,
  type Deed,
  type Question,
} from './choices.ts'
import type { Group } from './command.ts'
import { FoundRows, listing, rowId, rowOf, scrolledTo } from './FoundRows.tsx'
import { nextInGrid } from './gridKeys.ts'
import type { HelpEntry } from './helpEntries.ts'
import { Icon } from './icons.tsx'
import { keepFocus } from './keepFocus.ts'
import { keyName } from './keyNames.ts'
import { closingFirst, CommandGroup, commandsAt } from './CommandMenu.tsx'
import { KIND_WORD } from './kinds.ts'
import { isOffered, offeredWhen, whereOf, type Where } from './lookup.ts'
import { commandsIn, commandsOf, MENUS, type MenuName } from './menus.ts'
import { PictureOf } from './PictureOf.tsx'
import { useHasKeyboard, usePointer } from './pointer.ts'
import { Opener, Popover } from './Popover.tsx'
import { usePreviewOf } from './preview.ts'
import { useSettings } from './settings.ts'
import { useEditor } from './store.ts'
import { hint, type Run } from './Tool.tsx'
import { tryOut } from './tryOut.ts'
import { noteUsed } from './used.ts'

function idOf(menu: MenuName): string {
  return `menu-${menu}`
}

// A button of a bar that opens a menu of pictures, with the menu's name on it.
// Like a tool, it keeps its place and is dimmed where the mode offers nothing of
// its menu, and says where the menu's commands work; it still opens.
export function PictureOpener({ menu }: { menu: MenuName }) {
  const { title } = MENUS[menu]
  const why = useEditor((editor) => {
    const where = whereOf(editor)
    const commands = commandsIn(menu, where)
    const [first] = commands
    const isDimmed = !commands.some((command) => isOffered(command, where))
    return first && isDimmed ? offeredWhen(first) : undefined
  })
  return (
    <Opener
      popover={idOf(menu)}
      className="tool"
      says={why && `${title}, ${why}`}
      dimmed={why !== undefined}
      onPointerDown={keepFocus}
    >
      <span>{title}</span>
    </Opener>
  )
}

// What unfolds the rest of a group, which stands last in it.
type Unfolder = { unfolds: Group; count: number }
type Item = Choice | Unfolder

function isUnfolder(item: Item): item is Unfolder {
  return 'unfolds' in item
}

// A group's choices as they are shown: those wanted less often are folded away
// until they are asked for, but for one that is on.
function itemsOf(
  group: Group,
  choices: Choice[],
  isUnfolded: boolean,
  isShownAnyway: (choice: Choice) => boolean,
): Item[] {
  const shown = choices.filter(
    (choice) => isUnfolded || !choice.command?.isRare || isShownAnyway(choice),
  )
  const count = choices.length - shown.length
  return count > 0 ? [...shown, { unfolds: group, count }] : shown
}

// One thing to choose: a picture of what it puts on the page, and its name.
function Tile(props: {
  id: string
  item: Item
  isChosen: boolean
  isPressed: boolean
  isHere: boolean
  onLook: () => void
  onChoose: () => void
}) {
  const { item, isChosen, isPressed, isHere } = props
  const common = {
    id: props.id,
    role: 'option',
    'aria-selected': isChosen,
    ref: scrolledTo(isChosen),
    // A mouse that only stands there while the menu scrolls looks at nothing.
    onPointerMove: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse') props.onLook()
    },
    onClick: props.onChoose,
  }
  if (isUnfolder(item)) {
    return (
      <div
        {...common}
        className="tile"
        aria-description="Those wanted less often"
      >
        <span className="pictured">
          <Icon name="more" />
        </span>
        <span>{item.count} more</span>
      </div>
    )
  }
  const { command, label, picture, title, meaning } = item
  return (
    <div
      {...common}
      className={isQuestion(item) ? 'tile asks' : 'tile'}
      aria-checked={isPressed}
      aria-disabled={isHere ? undefined : true}
      aria-description={
        command?.title === title ? hint(command, isHere) : title
      }
    >
      {picture && (
        <span className="pictured">
          <PictureOf picture={picture} />
        </span>
      )}
      <span>{label}</span>
      {meaning && <small>{meaning}</small>}
    </div>
  )
}

function isHereNow(item: Item, where: Where): boolean {
  if (isUnfolder(item)) return true
  const command =
    item.command ?? (isQuestion(item) ? item.answers[0]?.command : undefined)
  return command !== undefined && isOffered(command, where)
}

// What is said of the picture that is looked at: its name, its key, and what is
// typed for it.
function Looked(props: { choice: Choice; where: Where }) {
  const { choice, where } = props
  const hasKeyboard = useHasKeyboard()
  const { title, keys = [], typed } = rowOf(choice, where, hasKeyboard)
  return (
    <>
      <span>{title}</span>
      {keys.length > 0 && (
        <kbd>{keys.map((key) => keyName(key)).join(' or ')}</kbd>
      )}
      {typed && <code>:{typed}</code>}
    </>
  )
}

// What Note has under its pictures: what is done to what is selected, and the
// keys of the mode at hand, each by its plain name, since none of them puts a
// mark of its own on the page. Only what the mode offers is listed.
function Named(props: { where: Where; run: Run }) {
  const offered = commandsAt('more').filter(
    (command) => !command.group && isOffered(command, props.where),
  )
  return [...Map.groupBy(offered, ({ kind }) => kind)].map(
    ([kind, commands]) => (
      <CommandGroup
        key={kind}
        legend={KIND_WORD[kind]}
        commands={commands}
        onRun={props.run}
      />
    ),
  )
}

// What is in a menu while it is open: a field that finds a thing by any word
// for it, and under it the menu's own things as pictures, or what was found.
// What asks which opens its answers in their place, with the field taking any
// other. The keyboard stays in the field: the arrows go from one to the next,
// and Enter chooses. What is looked at is shown on the music.
export function Pictures(props: { menu: MenuName; run: Run }) {
  const { menu } = props
  const { groups, search } = MENUS[menu]
  const { arrows } = useSettings()
  const editor = useEditor((editor) => editor)
  const isByTouch = usePointer() === 'touch'
  const hasKeyboard = useHasKeyboard()
  const where: Where = { ...whereOf(editor), arrows }
  const [text, setText] = useState('')
  const [asked, setAsked] = useState<string>()
  const [unfolded, setUnfolded] = useState<Group[]>([])
  // The one looked at, once the arrows or the mouse have gone to it.
  const [looked, setLooked] = useState<number>()
  const input = useRef<HTMLInputElement>(null)
  const list = useId()

  const sections = groups
    .map(({ group, heading }) => ({
      group,
      heading,
      choices: choicesOf(commandsOf(group, where), editor),
    }))
    .filter(({ choices }) => choices.length > 0)
  const own = sections.flatMap(({ choices }) => choices)
  const question = [...own, ...choicesFound('', editor, where)].find(
    (choice): choice is Question =>
      isQuestion(choice) && choice.typed === asked,
  )
  const isTyped = text.trim() !== ''
  const shown = sections.map((section) => ({
    ...section,
    items: itemsOf(
      section.group,
      section.choices,
      unfolded.includes(section.group),
      (choice) => isOn(choice, editor),
    ),
  }))
  const items: Item[] = question
    ? answersFound(question, text, editor)
    : isTyped
      ? choicesFound(text, editor, where, own)
      : shown.flatMap((section) => section.items)

  // What Enter would choose before anything is gone to: the best found, or the
  // answer in force.
  const inForce = items.findIndex(
    (item) => !isUnfolder(item) && isOn(item, editor),
  )
  const byItself = isTyped ? 0 : question ? Math.max(inForce, 0) : -1
  const at = Math.min(looked ?? byItself, items.length - 1)
  const item = items[at]
  const shownItem = item && !isUnfolder(item) ? item : undefined
  // What is so already needs no reason why it can't be done.
  const isAsItIs = shownItem !== undefined && isOn(shownItem, editor)
  const choice =
    shownItem && !isQuestion(shownItem) ? pressed(shownItem, editor) : shownItem
  const tried =
    choice && !isQuestion(choice) ? tryOut(choice, editor) : undefined
  const why = tried?.isDone || isAsItIs ? undefined : tried?.says
  // The answer in force is taken off the music only once it is gone to.
  const isGoneTo = looked !== undefined || !isAsItIs
  usePreviewOf(isGoneTo ? choice : undefined)

  function start(question: string | undefined) {
    setAsked(question)
    setText('')
    setLooked(undefined)
  }

  function run({ command, answer }: Deed) {
    noteUsed(typedName(command))
    document.getElementById(idOf(menu))?.hidePopover()
    props.run(command, answer)
  }

  function choose(index: number) {
    const chosen = items[index]
    if (!chosen) return
    if (isUnfolder(chosen)) {
      setUnfolded([...unfolded, chosen.unfolds])
      setLooked(index)
    } else if (isQuestion(chosen)) start(chosen.typed)
    else {
      const deed = pressed(chosen, editor)
      // What the music refuses is said here, where another can be chosen. What
      // is for another mode is said with the button that goes there.
      const { isDone, offer } = tryOut(deed, editor)
      if (isDone || offer) run(deed)
      else setLooked(index)
    }
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const { key } = event
    const isBack =
      question && (key === 'Escape' || (key === 'Backspace' && text === ''))
    const next = isTyped
      ? { ArrowDown: at + 1, ArrowUp: at - 1 }[key]
      : nextInGrid(key, list, at)
    if (isBack) start(undefined)
    else if (key === 'Enter') choose(at)
    else if (next !== undefined) {
      setLooked(Math.max(0, Math.min(next, items.length - 1)))
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  const tile = (item: Item, index: number) => (
    <Tile
      key={isUnfolder(item) ? item.unfolds : item.typed}
      id={rowId(list, index)}
      item={item}
      isChosen={index === at}
      isPressed={!isUnfolder(item) && isOn(item, editor)}
      isHere={isHereNow(item, where)}
      onLook={() => index !== at && setLooked(index)}
      onChoose={() => choose(index)}
    />
  )
  const asks = question?.asks ?? search

  return (
    <div className="picture-menu">
      <div className="finder">
        {question && (
          <button
            type="button"
            className="tool"
            aria-label="Back"
            onPointerDown={keepFocus}
            onClick={() => start(undefined)}
          >
            <Icon name="back" />
          </button>
        )}
        <input
          {...listing(list, at)}
          ref={input}
          // A finger's keyboard would cover the pictures, so it comes up at a
          // tap on the field.
          data-waits={isByTouch || undefined}
          aria-label={asks}
          placeholder={asks}
          autoCapitalize="none"
          autoComplete="off"
          enterKeyHint="go"
          value={text}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setText(event.target.value)
            setLooked(undefined)
          }}
        />
        <p className="looked" role="status">
          {/* A row that was found says the rest itself. */}
          {why ??
            (choice && !isTyped && <Looked choice={choice} where={where} />)}
        </p>
      </div>
      {isTyped ? (
        <FoundRows
          id={list}
          name="Found"
          rows={items
            .filter((item): item is Choice => !isUnfolder(item))
            .map((choice) => rowOf(choice, where, hasKeyboard))}
          chosen={at}
          onChoose={choose}
        />
      ) : (
        <div
          id={list}
          className="tiles"
          role="listbox"
          aria-label={question?.title ?? MENUS[menu].title}
          onPointerDown={keepFocus}
          onPointerLeave={() => setLooked(undefined)}
        >
          {question ? (
            <div
              className="tile-group"
              role="group"
              aria-label={question.title}
            >
              {items.map(tile)}
            </div>
          ) : (
            shown.map(({ group, heading, items: own }) => (
              <div
                key={group}
                className="tile-group"
                role="group"
                aria-label={heading ?? MENUS[menu].title}
              >
                {heading && <h3 aria-hidden="true">{heading}</h3>}
                {own.map((item) => tile(item, items.indexOf(item)))}
              </div>
            ))
          )}
        </div>
      )}
      {menu === 'more' && !question && !isTyped && (
        <Named where={where} run={closingFirst(idOf(menu), props.run)} />
      )}
    </div>
  )
}

// A menu of the editing bar.
export function PictureMenu(props: {
  menu: MenuName
  run: Run
  // The entry of Help about it.
  about?: HelpEntry
}) {
  const { menu, run } = props
  return (
    <Popover
      id={idOf(menu)}
      title={MENUS[menu].title}
      about={props.about}
      isFresh
    >
      <Pictures menu={menu} run={run} />
    </Popover>
  )
}
