// A sound file made of plain tones, for Record to hear.

// A note of a made recording: its MIDI number, and its times in seconds.
export type Tone = [midi: number, start: number, end: number]

const RATE = 22050

// A sound file with these tones in it, one after another, as a recorder would
// blow them.
export function soundFile(tones: Tone[], seconds: number) {
  const samples = Array.from({ length: seconds * RATE }, () => 0)
  for (const [midi, start, end] of tones) {
    const turn = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12)) / RATE
    for (let at = Math.round(start * RATE); at < end * RATE; at += 1) {
      const time = at / RATE
      const swell = Math.min(1, (time - start) / 0.02, (end - time) / 0.02)
      samples[at] = 0.3 * swell * Math.sin(turn * at)
    }
  }
  const file = Buffer.alloc(44 + 2 * samples.length)
  file.write('RIFF')
  file.writeUInt32LE(36 + 2 * samples.length, 4)
  file.write('WAVEfmt ', 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(1, 22)
  file.writeUInt32LE(RATE, 24)
  file.writeUInt32LE(2 * RATE, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write('data', 36)
  file.writeUInt32LE(2 * samples.length, 40)
  for (const [at, sample] of samples.entries()) {
    file.writeInt16LE(Math.round(sample * 32767), 44 + 2 * at)
  }
  return { name: 'My tune.wav', mimeType: 'audio/wav', buffer: file }
}
