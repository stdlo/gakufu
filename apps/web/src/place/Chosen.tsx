import { identityOf, PhraseError, phraseOf, secretOf } from '@gakufu/place'
import { useEffect, useState } from 'react'
import { arePagesAway } from '../book/bringing.ts'
import { onSynced, usePlace } from '../place.ts'
import { AddDevice } from './AddDevice.tsx'
import { loadKept, type Kept } from './identity.ts'
import { typedIn, useWork, WordList, WordsField } from './panelParts.tsx'
import { RoomLine } from './RoomLine.tsx'
import { wordsOf } from './standingWords.ts'
import { keepSecret, leavePlace } from './syncing.ts'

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

// Says that some pages can't be fetched once syncing is stopped, where there are
// any that are not on this device.
function PagesAway() {
  const [isSo, setSo] = useState(false)
  useEffect(() => {
    const read = () => void arePagesAway().then(setSo, () => undefined)
    read()
    return onSynced(read)
  }, [])
  if (!isSo) return null
  return (
    <>
      <p>Some pages aren’t on this device.</p>
      <p>Before you stop: “Keep on this device”, in their menu.</p>
    </>
  )
}

// Asks for the words where an earlier Gakufu kept no secret, while syncing
// goes on. Once they are typed the secret is kept, and nothing asks again.
function WordsCheck(props: { kept: Kept }) {
  const { kept } = props
  const { run, isBusy, refusal } = useWork()
  return (
    <form
      className="form"
      onSubmit={(event) => {
        const [typed = ''] = typedIn(event, 'words')
        void run(async () => {
          const secret = await secretOf(typed)
          const { key } = await identityOf(secret)
          if (key !== kept.key) {
            throw new PhraseError('Those words are for other scores.')
          }
          await keepSecret(kept.address, secret)
        })
      }}
    >
      <p>
        {kept.hasPasskey
          ? 'Passkeys are gone. Type your words once.'
          : 'This device doesn’t have your words yet. Type them once.'}
      </p>
      <WordsField label="Your 24 words" />
      <button className="primary" disabled={isBusy}>
        Check them
      </button>
      {refusal}
      <p>Lost them? Stop, then start with a new invite code.</p>
    </form>
  )
}

function ShownWords(props: { secret: Uint8Array<ArrayBuffer> }) {
  const { secret } = props
  const [words, setWords] = useState<string[]>([])
  useEffect(() => {
    void phraseOf(secret).then(setWords)
  }, [secret])
  return (
    <>
      <p>Whoever has these words has your scores. Keep them safe.</p>
      <WordList words={words} />
    </>
  )
}

// Asks once whether to stop, and says what brings syncing back: it takes the key
// off this device.
function Stopping(props: { onWords: () => void }) {
  const { run, isBusy, refusal } = useWork()
  return (
    <>
      <p>Stop syncing here? Your scores stay here and on the server.</p>
      <p>To come back you need your 24 words, or another synced device.</p>
      <PagesAway />
      <button onClick={props.onWords}>Show the words</button>
      <button disabled={isBusy} onClick={() => run(leavePlace)}>
        Yes, stop
      </button>
      {refusal}
    </>
  )
}

// What a person who is in has chosen to do.
type Doing = 'adding' | 'words'

function Doing(props: { kept: Kept; doing: Doing; isOwnServer: boolean }) {
  const { kept, doing, isOwnServer } = props
  if (!kept.secret) return <WordsCheck kept={kept} />
  if (doing === 'adding') {
    return <AddDevice {...(!isOwnServer && { server: kept.address })} />
  }
  return <ShownWords secret={kept.secret} />
}

// How syncing stands, once it is on, and what can be done about it.
export function Chosen(props: { address: string; isOwnServer: boolean }) {
  const { standing, says } = usePlace()
  const kept = useKept()
  const [doing, setDoing] = useState<Doing | 'stopping'>()

  if (doing === 'stopping') {
    return (
      <>
        <Stopping onWords={() => setDoing('words')} />
        <button onClick={() => setDoing(undefined)}>Back</button>
      </>
    )
  }
  if (doing && kept) {
    return (
      <>
        <Doing kept={kept} doing={doing} isOwnServer={props.isOwnServer} />
        <button onClick={() => setDoing(undefined)}>Back</button>
      </>
    )
  }
  return (
    <>
      {!props.isOwnServer && (
        <p className="detail typed">{new URL(props.address).host}</p>
      )}
      <p role="status">{standing === 'noWords' ? wordsOf('kept') : says}</p>
      {kept && <RoomLine address={kept.address} />}
      {kept?.hasPasskey && <WordsCheck kept={kept} />}
      <button onClick={() => setDoing('adding')}>Add a device</button>
      <button onClick={() => setDoing('words')}>Show the words</button>
      <button onClick={() => setDoing('stopping')}>Stop syncing</button>
    </>
  )
}
