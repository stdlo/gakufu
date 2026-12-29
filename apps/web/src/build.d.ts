// Which build this is: the first letters of its commit, or "dev" for one
// made on a developer's machine. The build puts it in.
declare const __BUILD__: string

// “Send to Gakufu” as the address of a bookmark, which the build makes.
declare module 'virtual:bookmarklet' {
  const address: string
  export default address
}
