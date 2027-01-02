// Finding what the app does by its name or by another word for it, in a menu
// and in Find.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newScore, odeToJoy, writeEvents, type EventRef } from '@gakufu/core'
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
} from '../src/choices.ts'
import { COMMANDS } from '../src/commands.ts'
import { openScore, type Editor } from '../src/editor.ts'
import { inNextRow } from '../src/gridKeys.ts'
import { lineOffers, readLine } from '../src/line.ts'
import { commandById, whereOf } from '../src/lookup.ts'
import { commandsIn, type MenuName } from '../src/menus.ts'
import { setEditing } from '../src/modes.ts'
import { select } from '../src/selection.ts'
import { mostUsed } from '../src/used.ts'

// The edits ask the window whether a finger is used: here it is a keyboard.
Object.assign(globalThis, {
  window: { matchMedia: () => ({ matches: false }) },
})

function eventOf(measure: number, event: number): EventRef {
  return { part: 0, staff: 0, measure, voice: 0, event }
}

// "Ode to Joy" for piano, in Normal, with its first note selected.
function ode(): Editor {
  return select(setEditing(openScore(odeToJoy()), true), eventOf(0, 0))
}

// The score after a line is typed and Enter pressed.
function done(editor: Editor, line: string): Editor {
  const { run } = readLine(line, editor)
  assert.ok(run?.command.edit, line)
  return run.command.edit(editor, run.answer)
}

// What the field of a menu finds, by the titles.
function inMenu(menu: MenuName, text: string, editor = ode()): string[] {
  const where = whereOf(editor)
  const own = choicesOf(commandsIn(menu, where), editor)
  return choicesFound(text, editor, where, own).map(({ title }) => title)
}

// What stands under the Find line, by what completes it.
function underLine(text: string, editor = ode()): string[] {
  return lineOffers(text, editor, whereOf(editor)).offers.map(
    ({ typed }) => typed,
  )
}

function asked(typed: string, editor = ode()): Question {
  const question = choicesOf(COMMANDS, editor).find(
    (choice) => choice.typed === typed,
  )
  assert.ok(question && isQuestion(question), typed)
  return question
}

test('every command is found by its name and by what it was called, in the menus’ field and in Find, and its typed word says what Enter does', () => {
  const has = (choices: Choice[], title: string) =>
    choices.some(({ command }) => command?.title === title)
  for (const command of COMMANDS) {
    const { title, comparing } = command
    // What is for comparing with a page is there only as it is for that.
    const editor = { ...ode(), comparing }
    const where = whereOf(editor)
    const own = choicesOf(commandsIn('marks', where), editor)
    // Find finds as the field of a menu does, with no menu's own things first.
    assert.ok(has(choicesFound(title, editor, where, own), title), title)
    for (const name of [title, ...(command.formerly ?? [])]) {
      assert.ok(has(choicesFound(name, editor, where), title), name)
    }
    const typed = typedName(command)
    const { offers, isWhole } = lineOffers(typed, editor, where)
    assert.ok(
      isWhole || offers.some((one) => one.typed === typed) || command.ask,
      typed,
    )
    assert.doesNotMatch(readLine(typed, editor).says, /^Nothing is called/)
  }
})

test('a command that has a new name is found by the one it had, and typed by it still', () => {
  const editor = ode()
  const where = whereOf(editor)
  for (const [old, title, typed] of [
    ['lyrics mode', 'Words', 'words'],
    ['words mode', 'Words', 'words'],
    ['chords mode', 'Chords', 'chords'],
    ['words as text', 'Paste a verse', 'paste a verse'],
    ['stack', 'Write a chord', 'write a chord'],
    ['command list', 'Find', 'find'],
  ] as const) {
    assert.equal(choicesFound(old, editor, where)[0]?.title, title, old)
    assert.equal(underLine(old, editor)[0], typed)
  }
  assert.equal(readLine('lyrics mode', editor).run?.command.id, 'lyrics')
  assert.equal(readLine('chords mode', editor).run?.command.id, 'chords')
  // What a mode does not offer is named all the same, and says where it works.
  assert.equal(
    readLine('stack', editor).says,
    'Not in Edit: “Write a chord” works in Notes.',
  )
})

test('no two commands of one mode are typed alike', () => {
  const alike = COMMANDS.filter((command) =>
    COMMANDS.some(
      (other) =>
        other !== command &&
        typedName(other) === typedName(command) &&
        [other.in].flat().some((mode) => [command.in].flat().includes(mode)),
    ),
  )
  assert.deepEqual(alike.map(typedName), [])
})

test('a mark is found by any word a person has for it, the likeliest first', () => {
  for (const [text, first] of [
    ['short', 'Staccato'],
    ['dot', 'Staccato'],
    ['staccato', 'Staccato'],
    ['STACC', 'Staccato'],
    ['cresc', 'Crescendo'],
    ['soft', 'Dynamic: p'],
    ['louder', 'Dynamic: mf'],
    ['pause', 'Fermata'],
    ['small notes', 'Grace notes'],
    ['shake', 'Trill'],
  ] as const) {
    assert.equal(inMenu('marks', text)[0], first, text)
  }
  assert.ok(inMenu('marks', 'louder').includes('Crescendo'))
  assert.ok(inMenu('marks', 'hold').includes('Fermata'))
  assert.equal(inMenu('measure', 'slow down')[0], 'Tempo words here: rit.')
  assert.equal(inMenu('measure', 'sharps')[0], 'Key from here')
  assert.deepEqual(inMenu('marks', 'xyzzy'), [])
})

test('what a menu has comes first in its field, and the rest of the app after it', () => {
  assert.deepEqual(inMenu('marks', 'pause').slice(0, 3), [
    'Fermata',
    'Caesura',
    'Play or pause',
  ])
})

test('a mark that is on what is selected is shown as on, and only then', () => {
  const on = (editor: Editor) =>
    choicesOf(commandsIn('marks', whereOf(editor)), editor)
      .filter((choice) => isOn(choice, editor))
      .map(({ typed }) => typed)
  const plain = ode()
  assert.deepEqual(on(done(plain, 'staccato')), [...on(plain), 'staccato'])
  const marked = ['trill', 'fermata', 'grace d', 'finger 3', 'crescendo']
  const all = on(marked.reduce(done, plain))
  for (const typed of ['trill', 'fermata', 'grace', 'finger', 'crescendo']) {
    assert.ok(all.includes(typed), typed)
  }
  assert.ok(!on(done(done(plain, 'trill'), 'trill')).includes('trill'))
})

// "A" on a guitar's third string, with the note after it on the same one.
function onAString(): Editor {
  const { score } = writeEvents(
    newScore({
      id: 'riff',
      title: 'Riff',
      instrument: 'guitar',
      key: { fifths: 0, mode: 'major' },
      time: { beats: 4, beatType: 4 },
      measures: 2,
    }),
    { part: 0, staff: 0, measure: 0, voice: 0, tick: 0 },
    [2, 4].map((fret) => ({
      duration: { base: 'half', dots: 0 },
      notes: [
        { step: fret === 2 ? 'A' : 'B', alter: 0, octave: 3, string: 3, fret },
      ],
    })),
  )
  return select(setEditing(openScore(score), true), eventOf(0, 0))
}

test('a press on a picture that is on takes it off, in every menu, but for what a score always has', () => {
  const always = ['Clef from here', 'Key from here', 'Time from here']
  const pressedOn = (editor: Editor, deed: Deed) => {
    const { command, answer } = pressed(deed, editor)
    return command.edit?.(editor, answer) ?? editor
  }
  const tried: string[] = []
  const staying: string[] = []
  for (const editor of [ode(), onAString()]) {
    for (const menu of ['marks', 'measure'] as const) {
      const choices = choicesOf(commandsIn(menu, whereOf(editor)), editor)
      for (const choice of choices) {
        if (always.includes(choice.title)) continue
        for (const deed of isQuestion(choice) ? choice.answers : [choice]) {
          const on = pressedOn(editor, deed)
          if (isOn(deed, editor) || !isOn(deed, on)) continue
          tried.push(deed.typed)
          if (isOn(deed, pressedOn(on, deed))) staying.push(deed.typed)
        }
      }
    }
  }
  assert.deepEqual(staying, [])
  for (const typed of [
    ...['staccato', 'mf', 'slashes', 'grace d4', 'tremolo 1', 'finger 5'],
    ...['text pizz.', 'expression dolce', 'bend full', 'bend full release'],
    ...['bend pre full', 'hammer', 'tempo Allegro'],
  ]) {
    assert.ok(tried.includes(typed), `${typed} of ${tried.join(', ')}`)
  }
})

test('grace notes are chosen from those that are common, in the key of the measure, or typed', () => {
  const question = asked('grace')
  assert.deepEqual(
    question.answers.slice(0, 2).map(({ label }) => label),
    ['From a step above', 'From a step below'],
  )
  const [above] = question.answers
  assert.ok(above)
  const { edit } = above.command
  assert.ok(edit)
  assert.equal(isOn(above, edit(ode(), above.answer)), true)
  assert.deepEqual(
    answersFound(question, 'c# d', ode()).map(({ typed }) => typed),
    ['grace c# d'],
  )
  assert.equal(
    answersFound(question, '', done(ode(), 'grace d')).at(-1)?.title,
    'Remove the grace notes',
  )
})

test('a rehearsal mark is offered as the one after the last, and as the measure’s number', () => {
  const later = select(done(ode(), 'rehearsal A'), eventOf(4, 0))
  assert.deepEqual(
    asked('rehearsal', later).answers.map(({ answer }) => answer),
    ['B', '5'],
  )
})

test('a repeat, an ending, and a tempo are set from a menu with nothing but a note selected', () => {
  const repeated = done(select(ode(), eventOf(3, 0)), 'repeat signs')
  assert.equal(repeated.mode.name, 'normal')
  assert.equal(repeated.score.measures[3]?.repeatEnd, true)
  const { score } = done(ode(), 'tempo Allegro')
  assert.equal(score.measures[0]?.tempoWords, 'Allegro')
})

test('the Find line offers what completes it, the best first', () => {
  assert.deepEqual(underLine('stacc'), ['staccato', 'staccatissimo'])
  assert.deepEqual(underLine('time').slice(0, 3), [
    'time 2/4',
    'time 3/4',
    'time 4/4',
  ])
  assert.deepEqual(underLine('time 6'), ['time 6/4', 'time 6/8'])
  assert.equal(underLine('tempo A').includes('tempo Allegro'), true)
  assert.equal(underLine('f')[0], 'f')
  // Fingers mode begins with the same letters, and is not what is asked.
  assert.equal(underLine('finger')[0], 'finger 1')
  // What is put on the music comes before what goes about in the app.
  assert.deepEqual(underLine('smooth'), ['slur', 'expression legato'])
  // A mark comes before what only has the word that it is best known by.
  assert.equal(underLine('hold')[0], 'fermata')
  assert.equal(underLine('hold t')[0], 'hold through rests')
  assert.equal(underLine('tr')[0], 'trill')
  assert.deepEqual(underLine('xyzzy'), [])
})

test('an empty line offers a few to start with, and then everything else', () => {
  const offered = underLine('')
  assert.deepEqual(offered.slice(0, 7), [
    'staccato',
    'mf',
    'crescendo',
    'finger',
    'key',
    'time',
    'tempo',
  ])
  for (const typed of ['staccato', 'undo', 'slur', 'help']) {
    assert.equal(offered.filter((one) => one === typed).length, 1, typed)
  }
})

test('a line that says something that cannot be done offers no other in its place', () => {
  const editor = ode()
  const isWhole = (text: string) =>
    lineOffers(text, editor, whereOf(editor)).isWhole
  assert.equal(isWhole('tempo 0'), true)
  assert.equal(readLine('tempo 0', editor).run, undefined)
  assert.equal(isWhole('time 7'), true)
  assert.equal(underLine('time 7')[0], 'time 2/4')
  // With no answer yet there is nothing to refuse: the first is offered.
  assert.equal(isWhole('grace'), false)
  assert.match(underLine('grace')[0] ?? '', /^grace /)
})

test('a line with its own answer does that, whatever the usual ones are', () => {
  const editor = ode()
  for (const text of [
    'below Then faster.',
    'grace d e slur',
    'text con moto',
  ]) {
    const [first] = lineOffers(text, editor, whereOf(editor)).offers
    assert.ok(first && !isQuestion(first), text)
    assert.equal(first.typed, text)
  }
})

test('what was used last comes first, and then what was used most', () => {
  assert.deepEqual(
    mostUsed(['trill', 'mf', 'staccato', 'staccato', 'mf', 'staccato']),
    ['trill', 'staccato', 'mf'],
  )
  assert.deepEqual(mostUsed([]), [])
})

test('an arrow up or down goes to the nearest in the next row, over a gap between groups', () => {
  const box = (left: number, top: number) => ({
    left,
    right: left + 10,
    top,
    bottom: top + 10,
  })
  // Three in a row, two under them, and one far below.
  const boxes = [
    box(0, 0),
    box(10, 0),
    box(20, 0),
    box(0, 10),
    box(10, 10),
    box(0, 50),
  ]
  assert.equal(inNextRow(boxes, 2, 1), 4)
  assert.equal(inNextRow(boxes, 4, 1), 5)
  assert.equal(inNextRow(boxes, 5, -1), 3)
  assert.equal(inNextRow(boxes, 0, -1), undefined)
  assert.equal(inNextRow(boxes, 5, 1), undefined)
})

test('a new score offers its marks before it has a note', () => {
  const blank = setEditing(
    openScore(
      newScore({
        id: 'new',
        title: 'New',
        instrument: 'piano',
        key: { fifths: 0, mode: 'major' },
        time: { beats: 4, beatType: 4 },
        measures: 1,
      }),
    ),
    true,
  )
  assert.equal(inMenu('marks', 'staccato', blank)[0], 'Staccato')
  assert.equal(asked('grace', blank).answers.length, 6)
  assert.equal(commandById('find').key, ':')
})
