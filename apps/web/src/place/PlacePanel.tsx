import {
  AddressError,
  describePlace,
  identityOf,
  newSecret,
  PhraseError,
  phraseOf,
  placeAddress,
  PlaceError,
  secretOf,
  WrapError,
} from '@gakufu/place'
import { useEffect, useState, type FormEvent } from 'react'
import { STANDING_WORDS, usePlace } from '../place.ts'
import {
  addPasskey,
  holdsSecret,
  PasskeyError,
  secretByPasskey,
} from './passkey.ts'
import { joinPlace, keptNow, leavePlace, notePasskey } from './syncing.ts'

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

function whyNot(error: unknown): string {
  if (
    error instanceof AddressError ||
    error instanceof PhraseError ||
    error instanceof PasskeyError
  ) {
    return error.message
  }
  if (error instanceof WrapError) return 'That passkey is for other scores.'
  if (error instanceof PlaceError) {
    return error.status === undefined
      ? 'The place was not reached.'
      : 'The place refused.'
  }
  throw error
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

function Naming(props: { place: Found }) {
  return (
    <p className="detail">
      <span className="typed">{props.place.name}</span>
      {` · ${new URL(props.place.address).host}`}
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
  const [step, setStep] = useState<Step>({ at: 'address' })
  const { run, isBusy, refusal } = useWork()
  const hasPasskeys = usePasskeys()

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
        </div>
        {refusal}
      </>
    )
  }

  if (step.at === 'saving') {
    const { secret, words } = step
    return (
      <>
        <p>Write these down. They bring your scores back.</p>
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
          void run(async () => join(place, await secretOf(typed), false))
        }}
      >
        <WordsField label="The 24 words" />
        <button className="primary" disabled={isBusy}>
          Get my scores back
        </button>
      </form>
      {refusal}
    </>
  )
}

function Chosen(props: { standing: string | undefined }) {
  const kept = keptNow()
  const { run, isBusy, refusal } = useWork()
  const hasPasskeys = usePasskeys()
  // Whether the words are asked for, to add a passkey with.
  const [isAsking, setAsking] = useState(false)
  const [words, setWords] = useState<string[]>()
  const [note, setNote] = useState<string>()
  if (!kept) return null
  const place = kept

  // The secret, checked to be this person's: a passkey or the words of
  // another person's scores would wrap or show the wrong one.
  async function own(
    secret: Uint8Array<ArrayBuffer>,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const { key } = await identityOf(secret)
    if (key !== place.key) throw new WrapError()
    return secret
  }

  async function add(secret: Uint8Array<ArrayBuffer>): Promise<void> {
    await addPasskey(place.address, place, await own(secret))
    await notePasskey()
    setAsking(false)
    setNote('Passkey added.')
  }

  return (
    <>
      <Naming place={place} />
      {props.standing && <p role="status">{props.standing}</p>}
      <div className="actions">
        {hasPasskeys && (
          <button
            disabled={isBusy}
            onClick={() =>
              run(async () => {
                setNote(undefined)
                if (inHand) return add(inHand)
                if (place.hasPasskey) {
                  return add(await secretByPasskey(place.address))
                }
                setAsking(true)
              })
            }
          >
            Add a passkey
          </button>
        )}
        {place.hasPasskey && (
          <button
            disabled={isBusy}
            onClick={() =>
              run(async () => {
                const secret =
                  inHand ?? (await own(await secretByPasskey(place.address)))
                setWords(await phraseOf(secret))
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
      {isAsking && (
        <form
          onSubmit={(event) => {
            const typed = typedIn(event, 'words')
            void run(async () => add(await secretOf(typed)))
          }}
        >
          <WordsField label="The 24 words" />
          <button className="primary" disabled={isBusy}>
            Add the passkey
          </button>
        </form>
      )}
      {words && <Words words={words} />}
      {note && <p role="status">{note}</p>}
      {refusal}
    </>
  )
}

// Choosing a place and making the secret, or for a place in use where it
// stands and the ways back to the secret.
export function PlacePanel() {
  const { address, standing } = usePlace()
  // Web Crypto is there only on HTTPS, or on this computer itself.
  if (!window.isSecureContext) {
    return <p className="problem">A place needs Gakufu over HTTPS.</p>
  }
  return address ? (
    <Chosen standing={standing && STANDING_WORDS[standing]} />
  ) : (
    <Choosing />
  )
}
