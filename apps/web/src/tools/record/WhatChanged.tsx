// What the written music has otherwise than the take, in words.

export function fitted(music: { missing: number; octaves: number }): string[] {
  const { missing, octaves } = music
  const many = Math.abs(octaves)
  return [
    missing > 0 && `${missing} ${missing === 1 ? 'note' : 'notes'} left out.`,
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
