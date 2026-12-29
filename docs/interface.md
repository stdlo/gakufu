# The interface

The rules a change to how the app looks or what it says keeps to. The stylesheets hold the values, as variables in `apps/web/src/styles.css`.

## Spacing

- Every gap, padding, and margin is one of `--space-2` to `--space-24`; a test reads the stylesheets for it. The score's paper and the desk under it are the exception: their sides grow with the window, up to 32 pixels, and the paper ends with room to scroll its last line up the screen.
- 8 between controls in a row, 4 between a field's name and the field, 12 between the rows of a form, 16 inside what opens over the page, and 24 around a page.
- Nothing is lined up with a negative margin: the box that is off is put right.

## Type

- What is read or typed is 1rem, the headings of popovers and panels too, which are bold.
- What explains is `--text-small`.
- A name of a few words, such as a setting's, a field's, or the mode's, is a label: `--text-label`, in the look's small print.
- The serif is for the app's name and a score's title and composer. The print of the round label, and the letters inside a drawing, belong to the drawing.
- Anything that is music, such as a length, a rest, or an accidental, is in the music font at `--text-music`, and larger only when the sign is small beside a note. It is never a letter that looks like it.

## Controls

- Every button, field, and tool is `--control` high, which is 44 under a finger, and one with only an icon is square.
- A new kind of field joins the rule for `button`, `select`, `input`, and `textarea` before it is used. A field has the stronger edge, `--field-edge`, since its edge is all that shows it.
- The primary button, filled with the colour, finishes a form or begins a score. A form has one.
- What is pressed or chosen, and a button while what it opens is open, has the tint, with its words in ink.
- What is dimmed says why: in its tooltip, and on the status line when it is pressed.

## Colour

- The one colour is for what is chosen, the primary button, the focus ring, a notice, what is playing, and how far work is. `--warn` is for what is wrong, and for nothing else.
- Notes, Fingers, Lyrics, Chords, and Measures each have a colour besides, the one colour turned round the colour wheel, so that a glance at the cursor on the page says the mode. It is for the mode's word, its button's line, and its cursor, and for nothing else. `--unsure` tints a measure that an import was unsure of.
- A colour is a variable, never a value in a rule, and a test reads the stylesheets for it. The grain of the ground is a picture and has its own.

## Tools in the bars

- A tool of the top bar has one place, whatever the length of the score's title.
- On a phone the top bar is one row, the same while viewing and editing, and what needs more room, as the speed's slider does, opens from its button. Under 382 pixels View and Edit show only the one that is not on, whose name says both.

- A tool of the editing bar has one place in every mode. One that the mode does not offer is dimmed where it stands.
- What works in every mode comes before what some modes dim, so a narrow window cuts off only the latter. An edge with more past it is shaded, plainly in a light theme and a dark one.
- A phone has room for about seven tools, so there the ones the mode offers come first, and the dimmed ones after them. The offered ones have one order in every mode: undo and redo, the lengths and what goes with them, the marks, the voices, then Measure, Line, Transpose, and Play in.
- A tool has a word or a sign of music on it, and a tooltip with its command's name and key.
- What is wanted less often is in a menu: Measure and Marks open from the editing bar, Rests from the bar under the score, since it changes what is selected, and Score, which is about the score as a whole and works while viewing, from the top bar. A phone's top bar is full, so there Score opens from the editing bar. A menu is a popover that lists the commands the table of commands places there, sorted by what each is for, and closes when one is chosen. A field there has the answer in force, and what would take it away is a button of its own; a list there is chosen from and then set, since the arrow keys go through a closed list.
- The bar under the score does to the selection what the keys do, for a mouse or a finger, and holds the mode's own keys. It changes with the mode, as the keys do.
- A drag that changes music starts on what it changes, goes further than a click wobbles, is taken back by Escape, and ends when anything else changes the score. A finger that may be about to scroll changes nothing until it is lifted.
- What is said of a selection is on the status line for as long as it holds, and takes no more room than what it stands in for, so that the page stays still under a drag.
- What a change is made to alone, as one note of a chord is, is marked on the page for as long as that holds. What Delete leaves is not deleted by a second Delete until it is selected.
- No click changes the mode but on a button that names the mode it goes to, as “Measures: all” does in Normal.
- Every command has a button, in a bar or a menu, unless it moves or selects, which a pointer does on the page, or is a key of a text box; a test reads the table for it. A command names where its button stands, and Help reads that.

## What opens over the page

- It is a `Popover`, opened by an `Opener`: a heading that is the opener's own word, Close at the right, under its opener and no further left than the page's column, one at a time. One in which work goes on, as a take does in Play in, stays when another opens: Stop, Escape, or closing it ends the work, and keeps what was done. What would be lost by ending it, as a recording that is being written down, only Cancel drops, and it goes on with the popover closed.
- The keyboard goes to its first control, and back to the opener once it closes, or to the score when a pointer opened it.
- Escape closes it, and so does a press outside. That press does nothing else, wherever it falls, unless it is on the button of something else that opens, which opens in its place. `closeOnPressOutside` holds this for the whole page. What was typed in it is still there when it is opened again.
- Tab goes round inside a popover, as in any dialog that covers the page, since the page's keys do nothing until it closes. In the two that leave the score its keys, Tab goes out and on. In a menu, Tab closes it and goes on from its button. The command list and the typed line have one place for the keyboard, where Tab stays. These are the patterns for a dialog and a menu in the [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/patterns/), which say of Tab in a dialog: “If focus is on the last tabbable element inside the dialog, moves focus to the first tabbable element inside the dialog”, and in a menu: “move focus out of the menu or menubar, and close all menus and submenus”.
- Two stay open while the score is worked on, and leave it its keys: Transpose and Play in.
- Help is a popover: a search, what is done first, the modes, and each kind of thing folded under its heading, every line read from the table of commands, which has a newcomer’s words for the search. Its button is always in sight: on the top bar, in the library, and on a phone, whose top bar is full, at the end of the status line, which is as high as a finger there and has two lines for what is said of the mode.
- The command list, the typed line, and a score's menu have no heading. Each has one place for the keyboard, and closes by `useLeaving`.

## Messages

- What happened, then what to do, in one or two sentences, each with a full stop. After a colon comes a small letter.
- The words on a button, a command's name, and what is typed are in “curly” quotes, and an apostrophe is curly too, as in “the note’s fingers”; a test reads the source for it.
- A refusal stands where whoever caused it is looking: beside what caused it, or under the heading of the popover that is open, in the colour of a problem, with `role="alert"`, and goes when something else is done. In the editor it is a notice on the status line, in ink, and Escape clears it. Where one command would have worked, such as Edit while viewing or the mode a key belongs to, its button stands beside the notice, and only where a press on it does what the notice says, in the mode and on the instrument at hand; a test presses each.
- What means that work is not kept is a bar across the page with the button that keeps it. A score opened from a link has one, and is only for viewing until it is kept.
- What came of sharing a link is a bar over the score, or a line in its row in the library, with the link's length, until something else is done.
- A text that came from outside, such as the title of a score from a link, is not put in the app's own sentence, where it could pass for the app's words.
- Nothing asks “Really?”. What was taken away can be put back.
- An edit that can change nothing says why.
- What names what can be done instead names it first, and what was wrong after it.

## Motion

- Nothing moves by itself, slides, or fades: what a key or a press does is there at once.

## Words

- Score, part, staff, measure, and mode. Never piece for a score, nor bar for a measure.
- View and Edit are the switch. Normal, Notes, Fingers, Lyrics, Chords, and Measures are the modes of editing.
- Fingering is the panel, Fingers the mode, and fingerings what is drawn under the notes.
- Tempo is the score's, in beats a minute, a beat being the measure's: a dotted quarter in 6/8. Speed is the playback's.
- Commands on the button, and the command list in a sentence.
- Make a score, for every form that ends in one.
- Export for MusicXML, MIDI, and PDF, Print for paper, Save a copy for a Gakufu file, and Share a link for an address that holds the score.
- Keep for storing a score that came from a link.
- Close for what has opened, Cancel for stopping work under way, and Later for a notice that will be back.
- Delete for a score or a measure, and remove for a mark.
- An instrument has a capital as a choice or a heading, and none in a sentence.
- A distance is a semitone, a tone, or an octave where it has a name.
- A key has the name `keyName` gives it: Esc, ←, →, ↑, ↓, ⌫, Space, and ⌘ for Ctrl on a Mac. In a sentence, which a screen reader reads aloud, the signs are words, as `keyInWords` gives them: Backspace, Left arrow, and Command.
- Build, for which version is running, in Options, where it is looked up. The round label in the library says Pressing for the same thing, as a record's label does, and nothing else does.
