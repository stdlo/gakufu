// Why a file that was dropped or chosen off the library was not opened, and the
// pages it holds where the library can import them.
export type RefusedFile = { why: string; pages?: File[] }

// Says so over the screen that is open, which stays as it is.
export function FileNotice(props: {
  refused: RefusedFile
  onImport: (pages: File[]) => void
  onClose: () => void
}) {
  const { why, pages } = props.refused
  return (
    <p className="update" data-lies-over="notice" role="alert">
      {why}{' '}
      {pages && (
        <button onClick={() => props.onImport(pages)}>Import it</button>
      )}
      <button onClick={props.onClose}>Close</button>
    </p>
  )
}
