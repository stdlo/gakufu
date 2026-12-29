// What the script puts on a tab's page. Each thing is in a shadow root, out of
// reach of the page's own styles.

const STYLE = `
  :host { all: initial; }
  div {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    background: Canvas;
    color: CanvasText;
    color-scheme: light dark;
    font: 16px/1.4 system-ui, sans-serif;
  }
  .message {
    position: fixed;
    inset: auto 0 0;
    border-top: 1px solid;
  }
  p { flex: 1 1 240px; margin: 0; }
  button, a {
    box-sizing: border-box;
    min-height: 44px;
    padding: 8px 16px;
    border: 1px solid;
    border-radius: 6px;
    background: ButtonFace;
    color: ButtonText;
    font: inherit;
    text-decoration: none;
    cursor: pointer;
  }
`

function boxOf(...children: HTMLElement[]): {
  host: HTMLElement
  box: HTMLElement
} {
  const host = document.createElement('div')
  const style = document.createElement('style')
  style.textContent = STYLE
  const box = document.createElement('div')
  box.append(...children)
  host.attachShadow({ mode: 'open' }).append(style, box)
  return { host, box }
}

function buttonOf(words: string, press: () => void): HTMLElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = words
  button.addEventListener('click', press)
  return button
}

// A row at the very top, which moves the page down and covers none of it. The
// site may keep its own bar at the top of the window, so the row is over that.
export function showButton(words: string, press: () => void): void {
  const { host } = boxOf(buttonOf(words, press))
  host.style.cssText = 'display: block; position: relative; z-index: 2147483647'
  document.body.prepend(host)
}

let shown: HTMLElement | undefined

// Says something at the foot of the window until it is closed or something
// else is said, with a link to follow if there is one.
export function say(words: string, link?: HTMLAnchorElement): void {
  shown?.remove()
  const message = document.createElement('p')
  message.textContent = words
  const { host, box } = boxOf(
    message,
    ...(link ? [link] : []),
    buttonOf('Close', () => host.remove()),
  )
  box.className = 'message'
  box.setAttribute('role', 'alert')
  host.style.cssText = 'position: relative; z-index: 2147483647'
  document.body.append(host)
  shown = host
}
