import {
  AddressError,
  checkInvite,
  checkPlace,
  identityOf,
  inviteOf,
  newSecret,
  PhraseError,
  phraseOf,
  placeAddress,
  PlaceError,
  secretOf,
} from '@gakufu/place'
import { useEffect, useState } from 'react'
import { onSynced, usePlace } from '../place.ts'
import { loadKept, type Kept } from './identity.ts'
import { PLAIN, typedIn, useWork, WordsField } from './panelParts.tsx'
import { RoomLine } from './RoomLine.tsx'
import { wordsOf } from './standingWords.ts'
import { isKnownAt, joinPlace, leavePlace, noteWords } from './syncing.ts'

// The place that is asked unless a person names another.
const OWN_PLACE = 'https://place.gakufu.workers.dev'

// Where turning syncing on has come to. No place is used before the words
// that bring the secret back were shown and some of them typed back, or all
// of them typed in.
type Step =
  | { at: 'code' }
  | { at: 'words' }
  | {
      at: 'saving'
      address: string
      secret: Uint8Array<ArrayBuffer>
      words: string[]
      // Which of the words are asked for.
      asked: number[]
    }

// Whether this browser can sign for a place and stop asking one. One that
// can't gets no further, and says why.
async function isAble(): Promise<boolean> {
  if (!('any' in AbortSignal)) return false
  return identityOf(newSecret()).then(
    () => true,
    () => false,
  )
}

// Three of the words' numbers, one from each third, picked anew each time.
function threeOf(words: string[]): number[] {
  const third = words.length / 3
  return [0, 1, 2].map((nth) => Math.floor((nth + Math.random()) * third))
}

// The address that was typed, once a place answers there.
async function placeAt(typed: string): Promise<string> {
  const address = placeAddress(typed)
  try {
    await checkPlace(address)
  } catch (error) {
    const isNoPlace =
      error instanceof PlaceError &&
      error.status !== undefined &&
      error.status < 500
    if (isNoPlace) throw new AddressError('No sync server answers there.')
    throw error
  }
  return address
}

function Choosing() {
  const [isTooOld, setTooOld] = useState(false)
  useEffect(() => {
    void isAble().then((able) => setTooOld(!able))
  }, [])
  const [step, setStep] = useState<Step>({ at: 'code' })
  const [server, setServer] = useState(OWN_PLACE)
  const [code, setCode] = useState('')
  const { run, isBusy, refusal, forget } = useWork()

  function goTo(next: Step) {
    forget()
    setStep(next)
  }

  if (isTooOld) {
    return <p className="problem">This browser is too old. Update it.</p>
  }

  if (step.at === 'saving') {
    const { address, secret, words, asked } = step
    return (
      <>
        <p>Write these down. Nothing else brings your scores back.</p>
        <ol className="words-to-save">
          {words.map((word, index) => (
            <li key={index}>{word}</li>
          ))}
        </ol>
        <form
          className="form"
          onSubmit={(event) => {
            const typed = typedIn(event, 'word')
            void run(async () => {
              const isShown = asked.every(
                (index, nth) =>
                  typed[nth]?.trim().toLowerCase() === words[index],
              )
              if (!isShown) throw new PhraseError('Not the words shown.')
              await joinPlace(address, secret, inviteOf(code))
            })
          }}
        >
          <div className="fields words-asked">
            {asked.map((index) => (
              <label key={index} className="field">
                <span>Word {index + 1}</span>
                <input name="word" {...PLAIN} />
              </label>
            ))}
          </div>
          <button className="primary" disabled={isBusy}>
            Start syncing
          </button>
        </form>
        <button onClick={() => goTo({ at: 'code' })}>Back</button>
        {refusal}
      </>
    )
  }

  // Where another place than the owner's is named, out of the way.
  const otherServer = (
    <details>
      <summary>Another server</summary>
      <label className="field">
        <span>Address</span>
        <input
          inputMode="url"
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          value={server}
          onChange={(event) => setServer(event.target.value)}
        />
      </label>
    </details>
  )

  if (step.at === 'words') {
    return (
      <>
        <form
          className="form"
          onSubmit={(event) => {
            const [typed = ''] = typedIn(event, 'words')
            void run(async () => {
              const secret = await secretOf(typed)
              const address = await placeAt(server)
              // Words that are not this person's, or another place's, would
              // start an empty library here, which reads as the scores gone.
              if (!(await isKnownAt(address, secret))) {
                throw new PhraseError('Nothing is synced with those words.')
              }
              await joinPlace(address, secret)
            })
          }}
        >
          <WordsField label="The 24 words" />
          <button className="primary" disabled={isBusy}>
            Start syncing
          </button>
          {refusal}
        </form>
        <button onClick={() => goTo({ at: 'code' })}>Back</button>
        {otherServer}
      </>
    )
  }

  return (
    <>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            const invite = inviteOf(code)
            const address = await placeAt(server)
            await checkInvite(address, invite)
            const secret = newSecret()
            const words = await phraseOf(secret)
            const asked = threeOf(words)
            setStep({ at: 'saving', address, secret, words, asked })
          })
        }}
      >
        <label className="field">
          <span>Invite code</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            {...PLAIN}
          />
        </label>
        <button className="primary" disabled={isBusy}>
          Next
        </button>
        {refusal}
      </form>
      <p>Synced on another device already?</p>
      <button onClick={() => goTo({ at: 'words' })}>Type the words</button>
      {otherServer}
    </>
  )
}

// What this browser keeps of its place, read again whenever syncing has
// gone on.
function useKept(): Kept | undefined {
  const [kept, setKept] = useState<Kept>()
  useEffect(() => {
    const read = () => void loadKept().then(setKept, () => undefined)
    read()
    return onSynced(read)
  }, [])
  return kept
}

// Asks a person whose way back was a passkey for their words, while
// syncing goes on.
function WordsCheck(props: { kept: Kept }) {
  const { kept } = props
  const { run, isBusy, refusal } = useWork()
  return (
    <form
      className="form"
      onSubmit={(event) => {
        const [typed = ''] = typedIn(event, 'words')
        void run(async () => {
          const { key } = await identityOf(await secretOf(typed))
          if (key !== kept.key) {
            throw new PhraseError('Those words are for other scores.')
          }
          await noteWords(kept.address)
        })
      }}
    >
      <p>Passkeys are gone. Only your words bring your scores back.</p>
      <WordsField label="Your 24 words" />
      <button className="primary" disabled={isBusy}>
        Check them
      </button>
      {refusal}
      <p>Lost them? Stop syncing, then start again with a new code.</p>
    </form>
  )
}

function Chosen(props: { address: string }) {
  const { standing, says } = usePlace()
  const kept = useKept()
  const { run, isBusy, refusal } = useWork()
  return (
    <>
      {props.address !== OWN_PLACE && (
        <p className="detail typed">{new URL(props.address).host}</p>
      )}
      <p role="status">{standing === 'noWords' ? wordsOf('kept') : says}</p>
      {kept && <RoomLine address={kept.address} />}
      {kept?.hasPasskey && <WordsCheck kept={kept} />}
      <button disabled={isBusy} onClick={() => run(leavePlace)}>
        Stop syncing
      </button>
      {refusal}
    </>
  )
}

// Turning syncing on, or once it is on, how it stands and stopping it.
export function PlacePanel() {
  const { address } = usePlace()
  // Web Crypto is there only on HTTPS, or on this computer itself.
  if (!window.isSecureContext) {
    return <p className="problem">Syncing needs Gakufu over HTTPS.</p>
  }
  return address === undefined ? <Choosing /> : <Chosen address={address} />
}
