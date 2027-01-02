import { use, type ReactNode } from 'react'
import { InWindow } from './inWindow.ts'

// What holds a tool: all there is on the screen of the tools, or a part of what
// else is open where it is in a window.
export function ToolBox(props: { name: string; children: ReactNode }) {
  const { name, children } = props
  const Box = use(InWindow) ? 'div' : 'main'
  return (
    <Box className={`tool-box ${name}`} data-help="tools">
      {children}
    </Box>
  )
}
