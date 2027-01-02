// A ring that fills, clockwise from the top, for as long as a finger has to rest.
// It is a line that is drawn at its full size in every frame, since a ring that
// is enlarged as a picture of itself has a jagged edge.
export function FillingRing() {
  return (
    <svg className="filling-ring" viewBox="0 0 88 88" aria-hidden="true">
      <circle cx="44" cy="44" r="42" />
      <circle className="fills" cx="44" cy="44" r="42" />
    </svg>
  )
}
