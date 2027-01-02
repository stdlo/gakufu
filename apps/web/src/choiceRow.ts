import { isQuestion, isTypedTold, type Choice } from './choices.ts'
import type { Row } from './FoundRows.tsx'
import { isOffered, keysNow, offeredWhen, type Where } from './lookup.ts'

// A choice as a row says it. What is typed for it is for whoever has a keyboard.
export function rowOf(choice: Choice, where: Where, hasKeyboard: boolean): Row {
  const { title, picture, typed, command, meaning } = choice
  const isAnswer = !isQuestion(choice) && choice.answer !== ''
  const first = command ?? (isQuestion(choice) && choice.answers[0]?.command)
  const when =
    first && !isOffered(first, where) ? offeredWhen(first) : undefined
  // A key that does something else here is no way to it from here.
  const hasKey = !command?.toolIn || command.toolIn === where.mode
  const isTold = !command || isTypedTold(command)
  return {
    title,
    picture,
    notes: [meaning ?? [], command?.detail?.() ?? [], when ?? []].flat(),
    keys: command && !isAnswer && hasKey ? keysNow(command, where.arrows) : [],
    typed: hasKeyboard && isTold ? typed : undefined,
  }
}
