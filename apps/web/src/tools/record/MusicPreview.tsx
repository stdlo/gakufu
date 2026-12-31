import type { Score } from '@gakufu/core'
import { loadFonts, ScoreView } from '@gakufu/render'
import { useEffect, useRef, useState } from 'react'
import { useScoreDress } from '../../settings.ts'

const SCALE = 1
const SMALLEST = 0.6

// The music a take is written as, on its sheet of paper, under a name where
// there are two of them.
export function MusicPreview({ score, name }: { score: Score; name?: string }) {
  const scroller = useRef<HTMLDivElement>(null)
  const systems = useRef<HTMLDivElement>(null)
  const view = useRef<ScoreView>(undefined)
  const [width, setWidth] = useState(0)
  const [hasFonts, setFonts] = useState(false)
  const dress = useScoreDress()

  useEffect(() => {
    let isGone = false
    void loadFonts().then(() => {
      if (!isGone) setFonts(true)
    })
    return () => {
      isGone = true
    }
  }, [])

  useEffect(() => {
    const root = systems.current
    if (!root || !scroller.current) return
    const created = new ScoreView(root, scroller.current, () => undefined)
    view.current = created
    const sized = new ResizeObserver(() => setWidth(root.clientWidth))
    sized.observe(root)
    return () => {
      sized.disconnect()
      created.destroy()
    }
  }, [])

  useEffect(() => {
    if (!hasFonts || width === 0) return
    view.current?.update(score, width, {
      scale: SCALE,
      smallest: SMALLEST,
      measureNumbers: false,
      octaveMarks: true,
    })
  }, [score, width, hasFonts])

  return (
    <>
      {name && <p className="take-music-name">{name}</p>}
      <div
        className="take-music"
        ref={scroller}
        role="img"
        aria-label={name ?? 'The music'}
      >
        <div className="page" {...dress}>
          <div className="systems" ref={systems} />
        </div>
      </div>
    </>
  )
}
