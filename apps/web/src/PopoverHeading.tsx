// A popover's heading, with the button that closes it. Safari before 18.3
// on a phone does not close a popover at a tap outside it, and a phone
// has no Escape key.
export function PopoverHeading(props: { title: string; popover: string }) {
  return (
    <header className="popover-heading">
      <h2>{props.title}</h2>
      <button popoverTarget={props.popover} popoverTargetAction="hide">
        Close
      </button>
    </header>
  )
}
