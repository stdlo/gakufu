// What the written music has otherwise than the take, in words.

export function fitted(music: {
  missing: number
  shorter: number
  octaves: number
}): string[] {
  const { missing, shorter, octaves } = music
  const many = Math.abs(octaves)
  const notes = (count: number) => `${count} ${count === 1 ? 'note' : 'notes'}`
  return [
    missing > 0 && `${notes(missing)} left out.`,
    shorter > 0 && `${notes(shorter)} written shorter.`,
    octaves !== 0 &&
      `Moved ${octaves > 0 ? 'up' : 'down'} ${many} ${many === 1 ? 'octave' : 'octaves'}.`,
  ].filter((line) => line !== false)
}

export function WhatChanged({ lines }: { lines: string[] }) {
  return (
    <ul className="take-rounded" aria-label="What was changed">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}
