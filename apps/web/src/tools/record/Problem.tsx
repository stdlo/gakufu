// What went wrong, or what the user should know.
export function Problem({ children: said }: { children: string | undefined }) {
  if (!said) return null
  return (
    <p className="problem" role="alert">
      {said}
    </p>
  )
}
