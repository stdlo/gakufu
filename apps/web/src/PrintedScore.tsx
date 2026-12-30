import type { Score } from '@gakufu/core'
import { ScoreView, type Look } from '@gakufu/render'
import { useEffect, useRef } from 'react'

// How long a printed line is, in CSS pixels: a little less than an A4 or
// Letter page has between the margins browsers print with. Where a page
// has less, the stylesheet makes the lines smaller to fit.
const PAPER_WIDTH = 700

// The smallest the music is printed, as a share of its size on the screen, for
// a line to hold the measures that the score says it holds: a staff is then 5
// millimetres high, as in small print.
const SMALLEST = 1 / 2

// The score as it is printed, laid out for paper whatever the screen's
// width. The stylesheet shows it on paper only. It is drawn when the
// browser says it is about to print, and left in place: Safari on a phone
// says that it is done while it is still printing.
export function PrintedScore(props: { score: Score; look: Look }) {
  const { score, look } = props
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = box.current
    if (!root) return
    const view = new ScoreView(root, root, () => undefined)
    const draw = () => {
      view.update(score, PAPER_WIDTH, { ...look, smallest: SMALLEST })
      view.drawAll()
    }
    window.addEventListener('beforeprint', draw)
    return () => {
      window.removeEventListener('beforeprint', draw)
      view.destroy()
    }
  }, [score, look])

  return <div className="printed" ref={box} />
}
