// The features being tried, and whom each is on for. The server gives it to an
// admin alone, and tells everyone's devices the next time they ask it anyway.

import {
  adminOf,
  type FeaturesOn,
  type FeaturesSet,
  type TriedBy,
} from '@gakufu/place'
import { useEffect, useEffectEvent, useState } from 'react'
import { FEATURES, type Feature, type FeatureName } from '../featureList.ts'
import { noteFeatures, useTried } from '../features.ts'
import { loadKept } from './identity.ts'
import { useWork } from './panelParts.tsx'

const LISTED = Object.entries<Feature>(FEATURES) as [FeatureName, Feature][]

const CHOICES: [TriedBy, string][] = [
  ['nobody', 'Off'],
  ['me', 'Only me'],
  ['everyone', 'Everyone'],
]

// What is on for the admin, whose list says whom each is on for.
function onForAdmin(set: FeaturesSet): FeaturesOn {
  return Object.fromEntries(
    Object.entries(set).map(([name, triedBy]) => [name, triedBy !== 'nobody']),
  )
}

function FeatureChoice(props: {
  name: FeatureName
  feature: Feature
  triedBy: TriedBy
  onChoose: (triedBy: TriedBy) => void
}) {
  const { name, feature, triedBy, onChoose } = props
  const isOnHere = useTried(name)
  return (
    <fieldset className="kind">
      <legend>{feature.title}</legend>
      <p>{feature.does}</p>
      <div className="segmented">
        {CHOICES.map(([choice, word]) => (
          <label key={choice}>
            <input
              type="radio"
              name={name}
              checked={triedBy === choice}
              onChange={() => onChoose(choice)}
            />
            <span>{word}</span>
          </label>
        ))}
      </div>
      {isOnHere !== (triedBy !== 'nobody') && (
        <p role="status">It changes here once you close what is open.</p>
      )}
    </fieldset>
  )
}

// What was set at the server, and its address.
type Read = { set: FeaturesSet; address: string }

function Choices() {
  const [read, setRead] = useState<Read>()
  const { run, isBusy, refusal } = useWork()
  // The list is asked for as it is opened, and never before.
  const open = useEffectEvent(() => {
    void run(async () => {
      const kept = await loadKept()
      if (!kept) return
      const { address } = kept
      setRead({ set: await adminOf(address, kept).features(), address })
    })
  })
  useEffect(() => open(), [])

  if (!read) return refusal || <p role="status">Loading.</p>
  const { set, address } = read

  // Shown as chosen at once, and as it was before where the server refuses.
  function choose(name: FeatureName, triedBy: TriedBy) {
    if (isBusy) return
    const chosen = { ...set, [name]: triedBy }
    setRead({ set: chosen, address })
    void run(async () => {
      try {
        const kept = await loadKept()
        if (kept) await adminOf(address, kept).setFeature(name, triedBy)
      } catch (error) {
        setRead(read)
        throw error
      }
      noteFeatures(address, onForAdmin(chosen))
    })
  }

  return (
    <>
      {LISTED.map(([name, feature]) => (
        <FeatureChoice
          key={name}
          name={name}
          feature={feature}
          triedBy={set[name] ?? (feature.isOn ? 'everyone' : 'nobody')}
          onChoose={(triedBy) => choose(name, triedBy)}
        />
      ))}
      {refusal}
    </>
  )
}

export function FeaturesPanel() {
  if (LISTED.length === 0) return <p>Nothing is being tried now.</p>
  return <Choices />
}
