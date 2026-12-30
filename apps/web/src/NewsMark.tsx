import { useIsUnseen } from './news.ts'

// Says beside the build's name that something is new in it, until the list
// of what changed is opened.
export function NewsMark() {
  return useIsUnseen() && <mark className="news">New</mark>
}
