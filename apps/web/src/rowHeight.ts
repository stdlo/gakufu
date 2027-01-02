// Tells the stylesheets how high the row at the foot of a score is, with the
// room round it: it lies over the page, and what else stands at the foot there
// stands over the row. It is given as the row's `ref`.
export function tellRowHeight(
  row: HTMLDivElement | null,
): (() => void) | undefined {
  const editor = row?.closest<HTMLElement>('.editor')
  if (!row || !editor) return undefined
  const observer = new ResizeObserver(() => {
    editor.style.setProperty('--row-height', `${row.offsetHeight}px`)
  })
  observer.observe(row, { box: 'border-box' })
  return () => observer.disconnect()
}
