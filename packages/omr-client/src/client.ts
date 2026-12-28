import type { Health, JobStatus, Layout } from './contract.ts'

// Calls the import service. A call that fails rejects with an `Error`
// whose message can be shown to the user.
export class OmrClient {
  readonly #endpoint: string
  readonly #token: string

  constructor(endpoint: string, token: string) {
    this.#endpoint = endpoint.replace(/\/+$/, '')
    this.#token = token
  }

  health(): Promise<Health> {
    return this.#read('/health', (response) => response.json())
  }

  // Uploads a PDF or an image and resolves to the job's id. `pages` picks
  // pages, such as "2 4-6"; without it the service reads every page.
  async start(file: Blob, pages?: string): Promise<string> {
    const query = pages ? `?${new URLSearchParams({ pages })}` : ''
    const answer: { jobId: string } = await this.#read(
      `/jobs${query}`,
      (response) => response.json(),
      { method: 'POST', body: file },
    )
    return answer.jobId
  }

  status(id: string): Promise<JobStatus> {
    return this.#read(jobPath(id), (response) => response.json())
  }

  // The recognized score as an .mxl file.
  async result(id: string): Promise<Uint8Array> {
    const bytes = await this.#read(`${jobPath(id)}/result`, (response) =>
      response.arrayBuffer(),
    )
    return new Uint8Array(bytes)
  }

  layout(id: string): Promise<Layout> {
    return this.#read(`${jobPath(id)}/layout`, (response) => response.json())
  }

  // The image of a page as the engine read it; page 0 is the first.
  pageImage(id: string, page: number): Promise<Blob> {
    return this.#read(`${jobPath(id)}/pages/${page}`, (response) =>
      response.blob(),
    )
  }

  // Stops the job if it still runs, and deletes everything it left.
  async cancel(id: string): Promise<void> {
    await this.#call(jobPath(id), { method: 'DELETE' })
  }

  async #read<T>(
    path: string,
    readBody: (response: Response) => Promise<T>,
    init?: RequestInit,
  ): Promise<T> {
    const response = await this.#call(path, init)
    try {
      return await readBody(response)
    } catch (error) {
      throw new Error('The import service sent an answer that is unreadable.', {
        cause: error,
      })
    }
  }

  async #call(path: string, init: RequestInit = {}): Promise<Response> {
    let response: Response
    try {
      response = await fetch(this.#endpoint + path, {
        ...init,
        headers: { authorization: `Bearer ${this.#token}` },
      })
    } catch (error) {
      throw new Error('The import service did not answer.', { cause: error })
    }
    if (response.ok) return response
    if (response.status === 401) {
      throw new Error('The import service refused the token.')
    }
    throw new Error(await errorSentence(response))
  }
}

function jobPath(id: string): string {
  return `/jobs/${encodeURIComponent(id)}`
}

// The service explains a refusal as `{ error }`. Anything else, such as a
// proxy's own error page, is not worth showing.
async function errorSentence(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => undefined)
  if (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    typeof body.error === 'string'
  ) {
    return body.error
  }
  return `The import service failed (HTTP ${response.status})`
}
