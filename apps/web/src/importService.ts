// Where the import service is, as the owner entered it: kept in the
// browser, since it differs from one device to the next.

import { OmrClient } from '@gakufu/omr-client'

const KEY = 'gakufu.importService'

export type ImportService = { endpoint: string; token: string }

export function importService(): ImportService | undefined {
  const stored = localStorage.getItem(KEY)
  if (!stored) return undefined
  const { endpoint, token }: Partial<ImportService> = JSON.parse(stored)
  return endpoint && token ? { endpoint, token } : undefined
}

export function setImportService(service: ImportService): void {
  localStorage.setItem(KEY, JSON.stringify(service))
}

export function importClient(service: ImportService): OmrClient {
  return new OmrClient(service.endpoint, service.token)
}
