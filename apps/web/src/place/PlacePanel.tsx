import {
  AddressError,
  describePlace,
  identityOf,
  newSecret,
  OtherProtocol,
  PhraseError,
  phraseOf,
  placeAddress,
  PlaceError,
  PlaceLies,
  secretOf,
  WrapError,
} from '@gakufu/place'
import { useEffect, useState, type FormEvent } from 'react'
import { onSynced, usePlace } from '../place.ts'
import {
  addPasskey,
  holdsSecret,
  PasskeyError,
  secretByPasskey,
} from './passkey.ts'
import { loadKept, type Kept } from './identity.ts'
import { wordsOf } from './standingWords.ts'
import { isKnownAt, joinPlace, leavePlace, notePasskey } from './syncing.ts'

type Found = { address: string; name: string }

// Where choosing a place has come to. No place is used before a way back
// to the secret exists and has worked once: a passkey that was read back,
// or the words typed back in.
type Step =
  | { at: 'address' }
  | { at: 'found'; place: Found }
  | {
      at: 'saving'
      place: Found
      secret: Uint8Array<ArrayBuffer>
      words: string[]
    }
  | { at: 'back'; place: Found }

// The secret, while the page that made it or was given it is open, so that
// a passkey can be added without asking for it again.
let inHand: Uint8Array<ArrayBuffer> | undefined

// Whether a secret is this person's.
async function isOf(
  { key }: Kept,
  secret: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  return (await identityOf(secret)).key === key
}

// The secret in hand, while it is this person's. Another tab may have left
// the place since, and begun there as someone else.
async function secretInHand(
  person: Kept,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (inHand && !(await isOf(person, inHand))) inHand = undefined
  return inHand
}

// Whether this browser can sign for a place and stop asking one. One that
// can't gets no further than its address, and says why.
async function isAble(): Promise<boolean> {
  if (!('any' in AbortSignal)) return false
  return identityOf(newSecret()).then(
    () => true,
    () => false,
  )
}

function whyNot(error: unknown): string {
  if (
    error instanceof AddressError ||
    error instanceof PhraseError ||
    error instanceof PasskeyError
  ) {
    return error.message
  }
  if (error instanceof WrapError) return 'That passkey is for other scores.'
  if (error instanceof OtherProtocol) {
    return wordsOf(error.isLater ? 'newer' : 'older')
  }
  if (error instanceof PlaceLies) return wordsOf('wrong')
  if (error instanceof PlaceError) {
    if (error.status === undefined) return 'The place was not reached.'
    // No room, for another passkey as for another score, is the place's
    // answer and not a fault of its own: trying again later changes nothing.
    if (error.status === 507) return wordsOf('full')
    if (error.status >= 500) return 'The place is down. Try again later.'
    return wordsOf(error.reason ?? 'refused')
  }
  // Nothing foreseen: what it was is in the browser's log, and its name here.
  console.error(error)
  return `It failed: ${error instanceof Error ? error.name : 'no reason given'}.`
}

function typedIn(event: FormEvent<HTMLFormElement>, name: string): string {
  event.preventDefault()
  return String(new FormData(event.currentTarget).get(name) ?? '')
}

function Words(props: { words: string[] }) {
  return (
    <ol className="words-to-save">
      {props.words.map((word, index) => (
        <li key={index}>{word}</li>
      ))}
    </ol>
  )
}

function WordsField(props: { label: string }) {
  return (
    <label>
      {props.label}
      <textarea
        name="words"
        rows={3}
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        required
      />
    </label>
  )
}

// A place by its own name, once that is known, and its host.
function Naming(props: { place: Found }) {
  const { name, address } = props.place
  return (
    <p className="detail">
      {name !== '' && <span className="typed">{name}</span>}
      {name !== '' && ' · '}
      {new URL(address).host}
    </p>
  )
}

// Whether a passkey is offered: where the browser's can hold the secret.
function usePasskeys(): boolean {
  const [hasPasskeys, setHasPasskeys] = useState(false)
  useEffect(() => {
    void holdsSecret().then(setHasPasskeys, () => undefined)
  }, [])
  return hasPasskeys
}

// The work of a press, one at a time, with why it was not done said under
// the buttons.
function useWork() {
  const [problem, setProblem] = useState<string>()
  const [isBusy, setBusy] = useState(false)
  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    setBusy(true)
    try {
      await work()
    } catch (error) {
      setProblem(whyNot(error))
    } finally {
      setBusy(false)
    }
  }
  const refusal = problem && (
    <p className="problem" role="alert">
      {problem}
    </p>
  )
  return { run, isBusy, refusal }
}

async function join(
  place: Found,
  secret: Uint8Array<ArrayBuffer>,
  hasPasskey: boolean,
): Promise<void> {
  await joinPlace(place, secret, hasPasskey)
  inHand = secret
}

function Choosing() {
  const [isTooOld, setTooOld] = useState(false)
  useEffect(() => {
    void isAble().then((able) => setTooOld(!able))
  }, [])
  const [step, setStep] = useState<Step>({ at: 'address' })
  const { run, isBusy, refusal } = useWork()
  const hasPasskeys = usePasskeys()

  if (isTooOld) {
    return <p className="problem">This browser is too old for a place.</p>
  }

  if (step.at === 'address') {
    return (
      <form
        onSubmit={(event) => {
          const typed = typedIn(event, 'address')
          void run(async () => {
            const address = placeAddress(typed)
            const { name } = await describePlace(address).catch(
              (error: unknown) => {
                if (error instanceof PlaceError && error.status !== undefined) {
                  throw new AddressError('No place answers there.')
                }
                throw error
              },
            )
            setStep({ at: 'found', place: { address, name } })
          })
        }}
      >
        <label>
          Address
          <input
            name="address"
            inputMode="url"
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
            placeholder="place.example.org"
            required
          />
        </label>
        <button className="primary" disabled={isBusy}>
          Find it
        </button>
        {refusal}
      </form>
    )
  }

  const { place } = step
  const toFound = () => setStep({ at: 'found', place })
  if (step.at === 'found') {
    return (
      <>
        <Naming place={place} />
        <div className="actions">
          <button
            className="primary"
            onClick={() =>
              run(async () => {
                const secret = newSecret()
                const words = await phraseOf(secret)
                setStep({ at: 'saving', place, secret, words })
              })
            }
          >
            Keep my scores here
          </button>
          <button onClick={() => setStep({ at: 'back', place })}>
            Get my scores back
          </button>
          <button onClick={() => setStep({ at: 'address' })}>Back</button>
        </div>
        {refusal}
      </>
    )
  }

  if (step.at === 'saving') {
    const { secret, words } = step
    return (
      <>
        <p>Write these down. Without them your scores can’t be opened.</p>
        <Words words={words} />
        {hasPasskeys && (
          <button
            disabled={isBusy}
            onClick={() =>
              run(async () => {
                const identity = await identityOf(secret)
                await addPasskey(place.address, identity, secret)
                await join(place, secret, true)
              })
            }
          >
            Add a passkey
          </button>
        )}
        <form
          onSubmit={(event) => {
            const typed = typedIn(event, 'words')
            void run(async () => {
              const back = await secretOf(typed)
              if (back.join() !== secret.join()) {
                throw new PhraseError('Not the words shown.')
              }
              await join(place, secret, false)
            })
          }}
        >
          <WordsField label="The words, typed back" />
          <button className="primary" disabled={isBusy}>
            Start keeping
          </button>
        </form>
        <button onClick={toFound}>Back</button>
        {refusal}
      </>
    )
  }

  return (
    <>
      <Naming place={place} />
      {hasPasskeys && (
        <button
          disabled={isBusy}
          onClick={() =>
            run(async () => {
              const secret = await secretByPasskey(place.address)
              await join(place, secret, true)
            })
          }
        >
          Use a passkey
        </button>
      )}
      <form
        onSubmit={(event) => {
          const typed = typedIn(event, 'words')
          void run(async () => {
            const secret = await secretOf(typed)
            // Words that are not this person's, or another place's, would
            // start an empty library here, which reads as the scores gone.
            if (!(await isKnownAt(place.address, secret))) {
              throw new PhraseError('This place has nothing for those words.')
            }
            await join(place, secret, false)
          })
        }}
      >
        <WordsField label="The 24 words" />
        <button className="primary" disabled={isBusy}>
          Get my scores back
        </button>
      </form>
      <button onClick={toFound}>Back</button>
      {refusal}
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

function Chosen(props: { address: string; standing: string | undefined }) {
  const kept = useKept()
  const { run, isBusy, refusal } = useWork()
  const hasPasskeys = usePasskeys()
  // Whether the words are asked for, to add a passkey with.
  const [isAsking, setAsking] = useState(false)
  // The words that were asked for, and the key of whose they are.
  const [shown, setShown] = useState<{ key: string; words: string[] }>()
  const [note, setNote] = useState<string>()
  // The place is named, and can be left, before its keys are read.
  const place = kept ?? { address: props.address, name: '' }

  // The secret, checked to be this person's: a passkey or the words of
  // another person's scores would wrap or show the wrong one.
  async function own(
    person: Kept,
    secret: Uint8Array<ArrayBuffer>,
  ): Promise<Uint8Array<ArrayBuffer>> {
    if (!(await isOf(person, secret))) throw new WrapError()
    return secret
  }

  async function add(
    person: Kept,
    secret: Uint8Array<ArrayBuffer>,
  ): Promise<void> {
    await addPasskey(person.address, person, await own(person, secret))
    await notePasskey(person.address)
    setAsking(false)
    setNote('Passkey added.')
  }

  // The secret from the passkey made on this device. When that passkey
  // gives nothing, as one deleted from the keychain, the words are asked
  // for instead.
  async function addByPasskey(person: Kept): Promise<void> {
    try {
      await add(person, await secretByPasskey(person.address))
    } catch (error) {
      if (error instanceof PasskeyError) setAsking(true)
      throw error
    }
  }

  return (
    <>
      <Naming place={place} />
      {props.standing && <p role="status">{props.standing}</p>}
      <div className="actions">
        {kept && hasPasskeys && (
          <button
            disabled={isBusy}
            onClick={() =>
              run(async () => {
                setNote(undefined)
                const secret = await secretInHand(kept)
                if (secret) return add(kept, secret)
                if (kept.hasPasskey) return addByPasskey(kept)
                setAsking(true)
              })
            }
          >
            Add a passkey
          </button>
        )}
        {kept?.hasPasskey && (
          <button
            disabled={isBusy}
            onClick={() =>
              run(async () => {
                const secret =
                  (await secretInHand(kept)) ??
                  (await own(kept, await secretByPasskey(kept.address)))
                setShown({ key: kept.key, words: await phraseOf(secret) })
              })
            }
          >
            Show the words
          </button>
        )}
        <button
          disabled={isBusy}
          onClick={() =>
            run(async () => {
              inHand = undefined
              await leavePlace()
            })
          }
        >
          Leave the place
        </button>
      </div>
      {kept && isAsking && (
        <form
          onSubmit={(event) => {
            const typed = typedIn(event, 'words')
            void run(async () => add(kept, await secretOf(typed)))
          }}
        >
          <WordsField label="The 24 words" />
          <button className="primary" disabled={isBusy}>
            Add the passkey
          </button>
        </form>
      )}
      {shown && shown.key === kept?.key && <Words words={shown.words} />}
      {note && <p role="status">{note}</p>}
      {refusal}
    </>
  )
}

// Choosing a place and making the secret, or for a place in use where it
// stands and the ways back to the secret.
export function PlacePanel() {
  const place = usePlace()
  // Web Crypto is there only on HTTPS, or on this computer itself.
  if (!window.isSecureContext) {
    return <p className="problem">A place needs Gakufu over HTTPS.</p>
  }
  return place.address ? (
    <Chosen address={place.address} standing={place.says} />
  ) : (
    <Choosing />
  )
}
