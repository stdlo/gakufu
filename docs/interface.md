# The interface

The rules a change to how the app looks or what it says keeps to. The stylesheets hold the values, as variables: those every look shares in `apps/web/src/styles.css`, and those a look decides in its own stylesheet in `apps/web/src/looks`.

## Spacing

- Every gap, padding, and margin is one of `--space-2` to `--space-24`; a test reads the stylesheets for it. The four widest are drawn a quarter narrower than their names, but in Options. The score's paper and the desk under it are the exception: their sides grow with the window, up to 32 pixels, and the paper ends with room to scroll its last line up the screen.
- 8 between controls in a row, 4 between a field's name and the field, 12 between the rows of a form, 16 inside what opens over the page, and 24 around a page.
- Nothing is lined up with a negative margin: the box that is off is put right.

## Type

- Sizes follow the browser's own text size: the page is 14 pixels where that is 16, and a size in pixels is only a least one.
- What is read or typed is 1rem, the headings of popovers and panels too, which are bold unless the look sets them otherwise.
- What explains is `--text-small`.
- A name of a few words, such as a setting's, a field's, or the mode's, is a label: `--text-label`, in the look's small print. In Label the words on a button are small print too, but for a menu's commands, which are read as a list, and a line of To check, which is a sentence. A sentence never is, wherever it stands: a message on the status line is 1rem in the page's own letters, and the key hints there are `--text-small`. In small print or not, what the user typed keeps its capitals.
- No words are set under 11 pixels, in any look at any width, but for the round label's first lines, which say what the page says too.
- The serif is for the app's name and a score's title and composer. The print of the round label, and the letters inside a drawing, belong to the drawing.
- Anything that is music, such as a length, a rest, or an accidental, is in the music font at `--text-music`, and larger only when the sign is small beside a note. It is never a letter that looks like it.

## Controls

- Every button, field, and tool is `--control` high, which is 44 under a finger, and one with only an icon is square. With a mouse the button beside a notice is only as high as the status line, so that a notice takes no room from the score.
- A new kind of field joins the rule for `button`, `select`, `input`, and `textarea` before it is used. A field has the stronger edge, `--field-edge`, since its edge is all that shows it.
- The primary button finishes a form or begins a score. A form has one. It is filled as the look fills it: with the colour in Label and Plain.
- What is pressed or chosen, and a button while what it opens is open, is marked as the look marks it: in Plain with the tint, its words in ink, and in Label printed solid in the colour. Words and a focus ring that stand on it have `--on-pressed`.
- With forced colours, as high contrast on Windows gives, a ground, a tint, and a shadow are not drawn. `forced.css` says there what is pressed, chosen, or focused with the system's colours and an outline, in every look.
- A setting of the app is shown in Options as a picture of each of its choices, side by side in one row that never wraps, each a radio button with its name. One that is on or off is a switch.
- Nothing in Options moves when something is chosen there: the panel, its scroll place, and every control stay where they are, in every look, light or dark. A setting that is not offered keeps its room, and one that only a look has stands in the room of one that the look does not offer. A line there is as high in every look's letters, and a name that would take a second line in some of them has the room for it. A test presses every choice in every look.
- What is dimmed says why: in its tooltip, and on the status line when it is pressed.
- The top of the library is one row where its column is as wide as it grows, from 821 pixels, and two on a narrower one, whose second has the ways to bring a score in. On a phone the search, with Help, has a row between them. The name takes the same room in Latin letters and in kanji, so a click on it moves nothing, in every look.

## Colour

- The marks of a hand on a neck or on keys are told apart by their outline: filled for the notes at the cursor, whole for the rest of the hand, and broken for where it goes next, with a second ring round what stays. The frame of the next shape in a row of them is broken too.
- The one colour is for what is chosen, the primary button, the focus ring, a notice, what is playing, and how far work is. `--warn` is for what is wrong, and for nothing else.
- Notes, Fingers, Lyrics, Chords, and Measures each have a colour besides, the one colour turned round the colour wheel, so that a glance at the cursor on the page says the mode. It is for the mode's word, its button while it is on, which has no other colour, and its cursor, on the page and on the piano keys, and for nothing else. `--unsure` tints a measure that an import or a take was unsure of. A mark on the page for something to check is a tag with a word for its kind, so that no two kinds, nor a mark and the line that follows the sound, are told apart by colour alone. The passage that repeats is tinted in the one colour, faintly, over every staff, with a line at each end and a knob on it to draw it by.
- A colour is a variable, never a value in a rule, and a test reads the stylesheets for it. The grain of the ground is a picture and has its own.

## Looks

- A look is one stylesheet in `looks`, named in `looks.ts` with whether it has a dark page, put on the page as `data-look`, and fetched when it is first worn. A look with a ground of its own has no dark page, and Options then offers no choice of light or dark, whose room it keeps.
- Every look gives a value to each variable the shared stylesheets leave to a look: the grounds and inks, the corners, and the small print. A variable that one look alone reads begins with that look's name. A test reads the stylesheets for both.
- A look may set the grounds and the ink; the face, weight, case, and spacing of the app's own words; the size of the app's name, of a popover's heading, and of a score's title on the screen; the shape and the edge of a control; how the primary button, the pressed, and the chosen show; the rules between things; what frames the paper; the shape of the mode's block; what stands in place of the round label; a texture or an ornament that no word stands on; and what a popover's opening starts from, which is one movement for every look, so that putting on another while Options is open starts none.
- The round label is small in the library from a tablet up, under the scores or beside them, and large where a window has room for all of its print. On a phone it stands at the foot of Options in place of the build's name. Each look draws its own, and Plain has one in Options alone.
- A look never changes the music, which is engraved as it is, in black on a light sheet and turned over on a dark one; nor what a control does, where it stands, or how large it is, nor how high a bar is, but for Treatise's status line, which on a large window is two staves high; nor the box of a popover, round which a heavier frame is drawn, and in from its edge no further than the words; nor the steps of spacing; nor what `--warn` and the modes' colours are for; nor the letters of a score's title and composer, which stay as they were typed.
- The score's sheet is dressed for itself, with the attributes the page has, so a dark theme can leave it light: `useScoreDress` gives them. What is drawn on the sheet takes its colours from the sheet's variables, and a variable made from them outside it, as a mode's colour is, is made again on it.
- In every look, on each of its grounds, with each paper and each colour, words are 4.5 to 1 against what they stand on, and a field's edge, the focus ring, and the cursor on the page 3 to 1. The modes' colours are told apart, and in Treatise and Riso a problem's from a notice's. A test computes every pair from the stylesheets' own values.
- All of a look but its variables is for the screen, inside `@media screen`: on paper a score is ink on white, whatever look is worn.
- A look that can't be fetched leaves the page in the one it wears, or in Label where it wears none yet, and the app says so. A font is waited for no longer than a second and a half.
- A look's font is a file the app serves, with its licence beside it and in `licences.txt`. It is fetched when the look is first worn, kept for use with no network, and never fetched for a look that is not worn.
- The picture of a look in Options is drawn by the look's own stylesheet.
- Riso has a simpler print, a switch under the looks in Options, in the place of light or dark, that is there only while Riso is worn: both inks in register, with no screen of dots, no discs, and one disc for a round label. Its inks, its type, and its paper are the same, and the picture of Riso shows which is on.

## Tools in the bars

- A tool of the top bar has one place, whatever the length of the score's title.
- The top bar is one row with every control in sight at every width from 320 pixels up, with something to check too. Over 800 pixels it has the words there is room for, by measuring, and drops the rest to icons in one order, the least needed first: the count's, Speed, Help, Commands, Piano, Options, Fingering, “This score”, Read, and last View and Edit. Up to 800 its tools are icons, and up to 660 the title is left to the page and the speed's slider opens from its button. Read stands there while viewing, from 840 pixels up, after View and Edit: the tools after it stand its width further on than while editing, and the title has that much less room; a narrower screen leaves it to `R` and the command list, and a list is read as it opens. On a phone the bar is the same while viewing and editing. Under 382 pixels View and Edit show only the one that is not on, whose name says both.

- A tool of the editing bar has one place in every mode. One that the mode does not offer is dimmed where it stands.
- What works in every mode comes before what some modes dim, so a narrow window cuts off only the latter. An edge with more past it is shaded, plainly in a light theme and a dark one.
- A phone has room for about seven tools, so there the ones the mode offers come first, and the dimmed ones after them. The offered ones have one order in every mode: undo and redo, the lengths and what goes with them, the marks, the voices, then `+`, Measure, Line, Transpose, and Play in. “More” stays at the right end of the row while the tools slide under it, and lists those that stand furthest along. Where an upright phone is 600 pixels high or less, the modes have no row: they are first in that list, and the piano's black and white keys are each 44 high, so that the score has more than a line of music in Notes.
- What writes notes is under the score and not in the editing bar: the letters for a mouse, or the piano keys for a finger, and below them One note, Copy, Cut, and Paste, and in the last row the moves, a rest, Stack, and Delete. The arrows keep their place in that row from mode to mode.
- A piano key is as wide as a finger, and so is the place that presses a black one, which is drawn narrower. The C keys say their octave. The keyboard slides, and nothing else in that part of the screen does. Its button on the top bar shows it in any mode, as the Fingering button does its panel, and it writes a note only in Notes, as a finger is lifted: elsewhere a key just sounds, as it goes down. It slides by itself to the keys that are lit, but not from under a finger.
- A tool has a word or a sign of music on it, and a tooltip with its command's name and key.
- What is wanted less often is in a menu: Measure, the octave lines, and Marks open from the editing bar, Rests from the bar under the score, since it changes what is selected, and “This score”, which is about the score as a whole and works while viewing, from the top bar. A menu is a popover that lists the commands the table of commands places there, sorted by what each is for, and closes when one is chosen. A field there has the answer in force, and what would take it away is a button of its own; a list there is chosen from and then set, since the arrow keys go through a closed list.
- The bar under the score does to the selection what the keys do, for a mouse or a finger, and holds the mode's own keys. It changes with the mode, as the keys do.
- A drag that changes music starts on what it changes, goes further than a click wobbles, is taken back by Escape, and ends when anything else changes the score. A finger that may be about to scroll changes nothing until it is lifted.
- What is said of a selection is on the status line for as long as it holds, and takes no more room than what it stands in for, so that the page stays still under a drag.
- A part of a mode that changes what its keys do is named in the mode's block after its word, as `NOTES · STACK`, `NORMAL · ONE NOTE`, and `LYRICS · AS TEXT` are, and goes when the mode is left.
- The status line names every state that changes what a key or a press does: the mode, a part of it, selecting, playing, and a score from a link that is not kept. Escape goes back one step: it closes what is open, or else stops what is playing, or else goes from one note of a chord to the chord, or else ends selecting, or else leaves the mode, and never goes past Normal.
- Selecting is a state with a name. While several notes or measures are selected, or selecting is held on, the status line has Select in the mode's place in Normal and Measures, in a block of the ink's colour, and after the mode's word in any other mode, as `NOTES · SELECT`, whose own keys still do their work; then how much is selected, then what is done to all of it and how selecting ends. `V` and “Select” hold it on, and every move or press then grows the selection until Escape; Shift with an arrow, a Shift-click, and a drag reach the same state, and the next plain move ends it. A change leaves the selection as it is. On a phone only how much is selected is said, and what a tap does once “Select” is on.
- What a change is made to alone, as one note of a chord is, is marked on the page for as long as that holds. What Delete leaves is not deleted by a second Delete until it is selected.
- No click changes the mode but on a button that names the mode it goes to, as “Measures: all” does in Normal.
- Every command has a button, in a bar or a menu, unless it moves or selects, which a pointer does on the page, or is a key of a text box; a test reads the table for it. One that would change nothing, such as the instrument a part already has, is not offered. A command names where its button stands, and Help reads that.

## Scrolling

- A box scrolls one way, and only when it holds more than fits: a row of tools sideways, and the score, a panel, and what opens over the page up and down. The page itself never scrolls sideways, and in the editor not at all.
- Letters set larger in the browser make a control higher, and wider only where its row has the room. On a phone the top bar's buttons share its width, none narrower than a finger, and a word on a key under the score or on the speed's button grows no further than its row still fits, by a size capped in `vw`: at twice the size nothing slides sideways that does not at the usual one.
- At its end a box keeps the swipe (`overscroll-behavior`), so nothing behind it moves, and the page behind what is open over it stays put.
- On a phone what is all in sight, as the row of modes is, does not slide what is beside it.

## Reading

- Reading is a way of viewing, not a mode: the status line's word stays View, and what ends it is Escape, its own key, or a tap in the middle of the page.
- While a score is read nothing is on the screen but the music, and in a list the bar that says where you are, and while a passage repeats, its marks. No tap or key there selects or changes anything.
- A turn shows the last whole line that was in sight again, at the top, and is made at once, with no slide: a player's eye is on the page. A turn back to the first line goes to the page's top, where the title is, or to that line first where the screen has no room for both.
- A turn lays nothing out and draws only the lines it brings into sight, before it shows them.
- The music is as large as the width allows: a line holds what a line of the full sheet holds, drawn to the width of the screen, and never smaller than the size chosen in Options.
- A score that is pages opens to be read. A turn shows the next page, or the next two side by side where both can be read, and shows no line twice, but on a page higher than the screen, which is turned in steps. The next page and the one before are drawn before they are turned to, and no other is held.
- What needs notes is absent from a score that is pages, not dimmed, and it stands on no bar of its own: what is done with its pages is in “This score”.
- The bar of a list is one row at the foot of the screen: the score before in the left corner, the score after in the right, each a finger wide, and between them the title and its number in the list.
- A finger drawn sideways across the page goes to the next or the last score of a list only while reading, where a finger selects nothing, and only when it goes much further sideways than up or down, which scrolls. On a score that is pages it turns the page, as a tap does.

## What opens over the page

- It is a `Popover`, opened by an `Opener`: a heading that is the opener's own word, Close at the right, under its opener, or over one in the lower half of the window, and no further left than the page's column, one at a time. It stands under the opener that was pressed, or for one opened from a library row's menu, under the row's button, and one opened from inside another, as Options is from “This score” on a phone, stands where that one stood and gives the keyboard back to where that one would. One in which work goes on, as a take does in Play in, stays when another opens: Stop, Escape, or closing it ends the work, and keeps what was done. What would be lost by ending it, as a recording that is being written down, only Cancel drops, and it goes on with the popover closed.
- The keyboard goes to its first control, and back to the opener once it closes, or to the score when a pointer opened it. Of the buttons that open one, only the one it was opened from looks pressed while it is open.
- Escape closes it, and so does a press outside. That press does nothing else, wherever it falls, unless it is on the button of something else that opens, which opens in its place. `closeOnPressOutside` holds this for the whole page. What was typed in it is still there when it is opened again.
- Tab goes round inside a popover, as in any dialog that covers the page, since the page's keys do nothing until it closes. In the two that leave the score its keys, Tab goes out and on. In a menu, Tab closes it and goes on from its button. The command list and the typed line have one place for the keyboard, where Tab stays. These are the patterns for a dialog and a menu in the [ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/patterns/), which say of Tab in a dialog: “If focus is on the last tabbable element inside the dialog, moves focus to the first tabbable element inside the dialog”, and in a menu: “move focus out of the menu or menubar, and close all menus and submenus”.
- How to do something outside the app, such as adding a bookmark, is numbered steps in the popover it is for, behind a line that opens them when they are not its main way. What was typed stays beside them.
- Two stay open while the score is worked on, and leave it its keys: Transpose and Play in.
- The app's own settings and a score's are two popovers with two openers, never one with two parts. Options holds what is the same for every score. “This score” is there only with a score open, and holds what is done with that score, repeating a passage of it first and then sharing, saving, exporting, and duplicating, and what is set for it: its instrument, its title and composer, what is shown under its staves, and its sound. A field, a list, or Repeat there closes it, as in every menu, and what another choice did is said under its heading. What is done with a score is one list, in `scoreActions.ts`, which the library's menu for a score reads too. For a score from a link both the list and the menu stop at what works without keeping it.
- Help is a popover: a search, what is done first, the modes, and each kind of thing folded under its heading, every line read from the table of commands, which has a newcomer’s words for the search; and last how things work: what the panels leave to it, each an entry that a panel’s “?” opens Help at, and how a passage is repeated. Its button is always in sight: on the top bar, in the library, and on a phone, whose top bar is full, at the end of the status line, which is as high as a finger there and has two lines for what is said of the mode.
- A panel stands beside the score and not over it, one at a time on its right: Fingering or To check. It leaves the score its keys, and its button in the top bar and its key show and hide it. The button of To check says how many things are left, is there only while there are some, and stands last in the bar so that nothing moves when it goes; on a phone held upright, where the row is full, it stands in the place of Fingering, which the command list still has. “This score” shows and hides the panel too, whether or not anything is left.
- The command list, the typed line, and a score's menu have no heading. Each has one place for the keyboard, and closes by `useLeaving`. Help opened by the typed line's “?” stands over the line, as over a panel: Escape closes Help alone, and the line has what was typed and the keyboard again.

## How much is said

The interface shows a thing and lets it be done. It does not explain itself: the explanation is in Help.

- A label is one to three words, 28 characters at most: the words on a control, a command's title, a heading, a field's name. A tooltip and an accessible name are the label and its key, and nothing more: “This score”, “Copy (Ctrl+C)”. A name that a screen reader needs more of, as a diagram's is, is still a name and never a sentence.
- The status line says a state in a few words, as `SELECT · 4 notes` does, and what its keys do as keys: as many hints as there is room for, the most useful first, and never a part of one.
- A notice or a refusal says what stopped it and the way on, in about eight words, 64 characters at most: “Viewing. E to edit.”
- A panel or a popover has no standing paragraph. It has at most one line under its heading, 64 characters at most, and only where a person would otherwise do the wrong thing.
- A fact that changes what a person does stays, as a fact: a size before a download, how long a wait is, a warning that protects work, as “Only in this browser. Save a copy.” is. Reasons, mechanisms, and what the app does inside are Help's, or nobody's.
- Nothing is said twice on one screen, and nothing says what the control beside it shows.
- Help has the explanations: what a thing is for, how to do it, and its keys, each plain and short, 120 characters a line at most, as is a numbered step of how to do something outside the app. What a panel leaves to Help is reached by the “?” beside the panel's heading, or beside the control or the line it is about, which opens Help at that entry, over the panel. An entry with no “?” of its own is found in Help: “Reading”, “The hand”, which the fingering panel leaves to it, “Importing a sound”, which stands after “Sounds” there, and “Repeating a passage”, which is done on the page. The README has the full account.
- The voice is a maker's, as on a record sleeve or a piece of hardware: nouns and verbs, no “which”, “whatever”, or “where it is”, and no sentence built to cover every case.
- What names a thing to press names the key where the main pointer is a mouse, and the button where it is a finger; `pointer.ts` decides which, for every sentence that has both.
- A test reads every command's title, every label and name, both of a choice between two included, every sentence, every numbered step, and every line of an import's report in the source for these lengths, a value in one counting as one letter.

## Messages

- What stopped it, then the way on, each with a full stop. After a colon comes a small letter.
- The words on a button, a command's name, and what is typed are in “curly” quotes, and an apostrophe is curly too, as in “the note’s fingers”; a test reads the source for it.
- A refusal stands where whoever caused it is looking: beside what caused it, or under the heading of the popover that is open, in the colour of a problem, with `role="alert"`, and goes when something else is done. In the editor it is a notice on the status line, in ink, and Escape clears it. Where one command would have worked, such as Edit while viewing or the mode a key belongs to, its button stands beside the notice, and only where a press on it does what the notice says, in the mode and on the instrument at hand; a test presses each.
- Where syncing with a place stands is one short sentence at the foot of the library and in Options: kept, a change that waits for the open score, waiting for the network or for a place that is down, a second copy made, or what the place refused and the way on, as “Check this device’s clock.” is. The line that says scores are only in this browser stays over it until the place has kept one. It never opens anything and never stops an edit.
- A notice that the sound failed has a “?” beside it, to an entry of Help that shows the state of the sound as text to copy: such a fault is seen on the user's own device and on no other. The text names no score and no person.
- What the app proposes, as the cuts of a book, is shown as it would be and made by one press. Until then nothing is made of it, and all of it can be changed.
- What means that work is not kept is a bar across the page with the button that keeps it. A score opened from a link has one, and is only for viewing until it is kept.
- What came of sharing a link is a bar over the score, or a line in its row in the library, with the link's length, until something else is done.
- A text that came from outside, such as the title of a score from a link, is not put in the app's own sentence, where it could pass for the app's words.
- A sheet that arrives by an address opens in the form a paste opens in, filled, and nothing is made of it until that is asked for. One that can't be read is a refusal in the library.
- Nothing asks “Really?”. What was taken away can be put back.
- An edit that can change nothing says why.
- What can't be done to a score whole, but can be to a part of it, is asked about and not refused: the form asks only what the score gives a choice of, starts at the likeliest answers, and says in a line what is left out.
- What names what can be done instead names it first, and what was wrong after it.

## Motion

- Nothing moves by itself, slides, or fades: what a key or a press does is there at once.
- A look may give what opens over the page an opening of its own, no longer than 150 milliseconds. It takes the keyboard at once all the same, and opens with no movement where the system asks for less motion.

## Words

- Score, part, staff, measure, and mode. Never piece for a score, nor bar for a measure. A piece is only what is cut from a book, and it is a score once it is cut.
- A book is pages that are cut into pieces, kept in the library or only to be read, and a score that is pages has no notes. Keep as pages for making one, Cut into pieces for making scores of it, on one screen whatever is made: Cut, Join, and End for where its pieces are, Keep for making them scores that are pages, and Read, or Read into notes, for scores of notes, and As it was for a page that is shown before it was cleaned. Never clean, crop, or import on a control.
- View and Edit are the switch. Normal, Notes, Fingers, Lyrics, Chords, and Measures are the modes of editing. Select is what the status line says while selecting, and is no mode.
- Fingering is the panel, Fingers the mode, and fingerings what is drawn under the notes.
- To check is the one list of what may be wrong in a score, and the name of its panel, its button, and its commands. Nothing is called a problem, a warning, or an error there, and a thing on it is passed as right, not resolved.
- Tempo is the score's, in beats a minute, a beat being the measure's: a dotted quarter in 6/8. Speed is the playback's.
- Repeat is playing a passage round and round. What is written in the music for playing a part of it again is a repeat sign.
- Commands on the button, and the command list in a sentence.
- Make a score, for every form that ends in one.
- Export for MusicXML, MIDI, and PDF, Print for paper, Save a copy for a Gakufu file, and Share a link for an address that holds the score.
- Keep for storing a score that came from a link.
- A place is where scores are kept beyond the browser, and “Kept at” is its line in Options. A score is kept at the place, the words bring scores back, and a person leaves a place. Never cloud, account, login, or upload, and sync only in Help.
- The ✓ after a score's date, in the library and in “This score”, is the one mark that the place has it as it is here. With no place there is none.
- Duplicate for a second score in the library, which “Save a copy” does not make.
- Close for what has opened, Cancel for stopping work under way, and Later for a notice that will be back.
- Delete for a score or a measure, and remove for a mark.
- An instrument has a capital as a choice or a heading, and none in a sentence.
- An instrument is what a part is written for, and a sound what it is played in. A sound played from recordings says that it loads, and its size, beside its name wherever it can be chosen, since choosing it fetches them.
- A distance is a semitone, a tone, or an octave where it has a name.
- Shift with a letter always changes the music. A plain letter moves, switches a mode, or is one of `S` for a slur, `T` for a tie, and `U` for undo, and a mode's own letters do that mode's work. What only shows something, as tablature under a staff, has no Shift letter.
- A key has the name `keyName` gives it: Esc, ←, →, ↑, ↓, ⌫, Space, and ⌘ for Ctrl on a Mac. In a sentence, which a screen reader reads aloud, the signs are words, as `keyInWords` gives them: Backspace, Left arrow, and Command.
- Options for the app's own settings, and “This score” for the open score's menu. Never settings or preferences.
- Build, for which version is running, in Options, where it is looked up. The round label says Pressing for the same thing, as a record's label does, and nothing else does. A press on either opens “What changed”.
