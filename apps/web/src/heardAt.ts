// The audio clock's time of the sound the player hears at a moment of
// the page's clock: a key is struck to the click as it is heard, which
// is a little after the audio clock played it.
export function heardAt(context: AudioContext, pageTime: number): number {
  const { contextTime, performanceTime } = context.getOutputTimestamp()
  if (contextTime === undefined || performanceTime === undefined) {
    return context.currentTime
  }
  return contextTime + (pageTime - performanceTime) / 1000
}
