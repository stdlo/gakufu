import { measureNumbers, type ImportReport } from '@gakufu/core'
import { loadScore, saveReport } from './db.ts'

// Keeps what an import left out or changed with the score it made.
export async function keepReport(
  id: string,
  report: ImportReport,
): Promise<void> {
  const stored = await loadScore(id)
  if (!stored || report.items.length === 0) return
  const numbers = measureNumbers(stored.score.measures)
  await saveReport({ ...report, id, numbers })
}
