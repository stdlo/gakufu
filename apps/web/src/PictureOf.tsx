import {
  PICTURE_HEIGHT,
  PICTURE_WIDTH,
  type Ink,
  type Picture,
} from './pictures.ts'

function Drawn({ ink }: { ink: Ink }) {
  if ('line' in ink) {
    return (
      <path
        className={ink.soft && 'soft'}
        d={ink.line}
        strokeWidth={ink.isThick ? 3 : 1.4}
      />
    )
  }
  if ('glyph' in ink) {
    return (
      <text
        className={ink.soft ? 'glyph soft' : 'glyph'}
        x={ink.x}
        y={ink.y}
        fontSize={ink.size}
      >
        {ink.glyph}
      </text>
    )
  }
  return (
    <text
      className={ink.isUpright ? 'words' : 'words slanted'}
      x={ink.x}
      y={ink.y}
      fontSize={ink.size}
    >
      {ink.words}
    </text>
  )
}

// The picture of what a command puts on the page. Its name is beside it, so a
// screen reader passes it by.
export function PictureOf({ picture }: { picture: Picture }) {
  return (
    <svg
      className="picture"
      viewBox={`0 0 ${PICTURE_WIDTH} ${PICTURE_HEIGHT}`}
      width={PICTURE_WIDTH}
      height={PICTURE_HEIGHT}
      aria-hidden="true"
    >
      {picture.map((ink, index) => (
        // What a picture is drawn of never changes its order.
        <Drawn key={index} ink={ink} />
      ))}
    </svg>
  )
}
