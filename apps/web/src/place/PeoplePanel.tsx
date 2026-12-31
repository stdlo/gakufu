// Who syncs with the server, how much each uses, and the codes that let
// someone in. The server gives it to an admin alone.

import {
  adminOf,
  type Admin,
  type Invited,
  type People,
  type Person,
} from '@gakufu/place'
import { useEffect, useEffectEvent, useState } from 'react'
import { loadKept } from './identity.ts'
import { typedIn, useWork } from './panelParts.tsx'
import { dayOf, roomIn, scoresUse, usedOf } from './roomWords.ts'

// How much one person may be given, to choose from.
const LIMITS = [100, 250, 500, 900, 2000, 5000].map((mb) => mb * 1_000_000)
const LONGEST_NAME = 40

// Does something as the admin, and then reads the list again.
type Act = (work: (admin: Admin) => Promise<void>) => void

// A bar of how much is used, for the eye alone: the words beside it say it.
function RoomBar(props: { used: number; limit: number }) {
  const { used, limit } = props
  const share = Math.min(1, used / Math.max(limit, 1))
  return (
    <span className="room-bar" aria-hidden="true">
      <span style={{ width: `${share * 100}%` }} />
    </span>
  )
}

function nameOf(person: Person, isSelf: boolean): string {
  if (isSelf) return 'You'
  return person.name ?? `Joined on ${dayOf(person.joined)}`
}

function NameForm(props: { person: Person; isBusy: boolean; act: Act }) {
  const { person, isBusy, act } = props
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        const [name = ''] = typedIn(event, 'name')
        act((admin) => admin.setName(person.key, name.trim()))
      }}
    >
      <label className="field">
        <span>Name</span>
        <input
          key={person.name}
          name="name"
          defaultValue={person.name}
          maxLength={LONGEST_NAME}
          autoComplete="off"
        />
      </label>
      <button disabled={isBusy}>Rename</button>
    </form>
  )
}

function LimitForm(props: { person: Person; isBusy: boolean; act: Act }) {
  const { person, isBusy, act } = props
  const limits = [...new Set([...LIMITS, person.limit])].toSorted(
    (one, other) => one - other,
  )
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        const [chosen] = typedIn(event, 'limit')
        act((admin) => admin.setLimit(person.key, Number(chosen)))
      }}
    >
      <label className="field">
        <span>Room</span>
        <select name="limit" defaultValue={person.limit}>
          {limits.map((limit) => (
            <option key={limit} value={limit}>
              {roomIn(limit)}
            </option>
          ))}
        </select>
      </label>
      <button disabled={isBusy}>Set</button>
    </form>
  )
}

function PersonRow(props: {
  person: Person
  isSelf: boolean
  hasFiles: boolean
  isBusy: boolean
  act: Act
}) {
  const { person, isSelf, hasFiles, isBusy, act } = props
  const { used, limit, scores, seen, isBlocked } = person
  const ofScores = scoresUse(person.scoreRoom)
  return (
    <li>
      <details>
        <summary>
          {nameOf(person, isSelf)}
          {isBlocked && ' (blocked)'}
          <span className="detail">{usedOf(used, limit)}</span>
          <RoomBar used={used} limit={limit} />
        </summary>
        <div className="form">
          <p>
            Joined on {dayOf(person.joined)}.
            {seen !== undefined && ` Last here on ${dayOf(seen)}.`}{' '}
            {scores === 1 ? '1 score.' : `${scores} scores.`}
          </p>
          {ofScores && <p>{ofScores} “Room” doesn’t change that.</p>}
          {!isSelf && <NameForm person={person} isBusy={isBusy} act={act} />}
          {hasFiles && <LimitForm person={person} isBusy={isBusy} act={act} />}
          {!isSelf && (
            <button
              className="aside"
              disabled={isBusy}
              onClick={() =>
                act((admin) => admin.setBlocked(person.key, !isBlocked))
              }
            >
              {isBlocked ? 'Unblock' : 'Block'}
            </button>
          )}
        </div>
      </details>
    </li>
  )
}

// A code that was just made, which is not shown again.
function NewCode(props: { code: string }) {
  const { code } = props
  const [said, setSaid] = useState('Shown only now. It lets one person in.')
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setSaid('Copied.')
    } catch {
      setSaid('Not copied. Select it and copy it.')
    }
  }
  async function share() {
    const app = location.origin + location.pathname
    try {
      await navigator.share({ text: `Invite code for Gakufu: ${code}\n${app}` })
    } catch (error) {
      // The sheet was closed without a choice.
      if (error instanceof DOMException && error.name === 'AbortError') return
      setSaid('Not shared. Copy it.')
    }
  }
  return (
    <div className="form">
      <p className="invite-code">{code}</p>
      <div className="choices">
        <button onClick={() => void copy()}>Copy</button>
        {'share' in navigator && (
          <button onClick={() => void share()}>Share</button>
        )}
      </div>
      <p role="status">{said}</p>
    </div>
  )
}

// Makes codes. One is shown for as long as it lets somebody in: it goes once it
// was cancelled, or used.
function Inviting(props: { invites: Invited[]; isBusy: boolean; act: Act }) {
  const [made, setMade] = useState<{ code: string; hash: string }>()
  const isGood = props.invites.some(({ hash }) => hash === made?.hash)
  return (
    <details>
      <summary>Invite someone</summary>
      <div className="form">
        <form
          className="form"
          onSubmit={(event) => {
            const form = event.currentTarget
            const [name = ''] = typedIn(event, 'name')
            props.act(async (admin) => {
              setMade(await admin.makeInvite(name.trim()))
              form.reset()
            })
          }}
        >
          <label className="field">
            <span>Their name</span>
            <input name="name" maxLength={LONGEST_NAME} autoComplete="off" />
          </label>
          <button className="primary" disabled={props.isBusy}>
            Make a code
          </button>
        </form>
        {made && isGood && <NewCode key={made.hash} code={made.code} />}
      </div>
    </details>
  )
}

function Waiting(props: { invites: Invited[]; isBusy: boolean; act: Act }) {
  const { invites, isBusy, act } = props
  if (invites.length === 0) return null
  return (
    <section>
      <h3>Codes not used yet</h3>
      <ul className="codes">
        {invites.map(({ hash, made, name }) => (
          <li key={hash}>
            <span>{name ?? `Made on ${dayOf(made)}`}</span>
            <button
              disabled={isBusy}
              onClick={() => act((admin) => admin.cancelInvite(hash))}
            >
              Cancel
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// The list as the server last gave it, and whose list it is.
type Read = { list: People; self: string }

export function PeoplePanel() {
  const [read, setRead] = useState<Read>()
  const { run, isBusy, refusal } = useWork()

  const act: Act = (work) =>
    void run(async () => {
      const kept = await loadKept()
      if (!kept) return
      const admin = adminOf(kept.address, kept)
      await work(admin)
      setRead({ list: await admin.people(), self: kept.key })
    })
  // The list is asked for as it is opened, and never before.
  const open = useEffectEvent(() => act(async () => undefined))
  useEffect(() => open(), [])

  if (!read) return refusal || <p role="status">Loading.</p>
  const { list, self } = read
  return (
    <>
      <div className="whole-room">
        Everyone together
        <span className="detail">{usedOf(list.used, list.limit)}</span>
        {list.limit !== undefined && (
          <RoomBar used={list.used} limit={list.limit} />
        )}
      </div>
      {refusal}
      <ul className="people">
        {list.people.map((person) => (
          <PersonRow
            key={person.key}
            person={person}
            isSelf={person.key === self}
            hasFiles={list.limit !== undefined}
            isBusy={isBusy}
            act={act}
          />
        ))}
      </ul>
      <Inviting invites={list.invites} isBusy={isBusy} act={act} />
      <Waiting invites={list.invites} isBusy={isBusy} act={act} />
    </>
  )
}
