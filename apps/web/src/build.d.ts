// Which build this is: the first letters of its commit, or "dev" for one
// made on a developer's machine. The build puts it in.
declare const __BUILD__: string
// When the commit it was made from was made, in seconds, and the first
// letters of the last commit up to it that brought a change to the list of
// what changed. Each is null where git can't tell it.
declare const __BUILD_DATE__: number | null
declare const __LAST_CHANGE__: string | null

// The address of the list of what changed, which the build makes.
declare module 'virtual:changelog' {
  const address: string
  export default address
}

// “Send to Gakufu” as the address of a bookmark, which the build makes.
declare module 'virtual:bookmarklet' {
  const address: string
  export default address
}
