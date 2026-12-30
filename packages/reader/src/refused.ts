// Why nothing was read, when the cause is the files or what was typed.
export type Refusal =
  | { kind: 'no such pages'; count: number }
  | { kind: 'no picture'; name: string }
  | { kind: 'locked'; name: string }
  | { kind: 'damaged'; name: string }
  | { kind: 'no music' }

export class ReadRefused extends Error {
  refusal: Refusal

  constructor(refusal: Refusal) {
    super(refusal.kind)
    this.refusal = refusal
  }
}
