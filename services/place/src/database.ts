// The two things a place asks of its SQLite, which each runtime gives it
// in its own way.

export type Value = string | number | Uint8Array<ArrayBuffer> | null
export type Row = Record<string, unknown>

export type Database = {
  // The rows a statement reads.
  all(sql: string, ...values: Value[]): Promise<Row[]>
  // Runs a statement that writes, and resolves with how many rows it changed.
  run(sql: string, ...values: Value[]): Promise<number>
}
