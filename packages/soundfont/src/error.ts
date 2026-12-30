// Why a soundfont was refused, in words for whoever chose it.
export class SoundfontError extends Error {}

export const DAMAGED = 'The soundfont is damaged. Download it again.'
export const IN_A_CHIP = 'This sound’s samples are not in the file.'
