import type { Locator, Page } from 'playwright'

// The trash, which the library has while something is in it.
export function trashOf(page: Page): Locator {
  return page.getByRole('region', { name: 'Trash' })
}

// Opens the trash, or leaves it open.
export async function openTrash(page: Page): Promise<Locator> {
  const trash = trashOf(page)
  await trash.waitFor()
  if ((await trash.locator('details[open]').count()) === 0) {
    await trash.locator('summary').click()
  }
  return trash
}

// The row of each thing in the open trash, or of the one with a title.
export function inTrash(page: Page, title?: string): Locator {
  const rows = trashOf(page).locator('.in-trash > li')
  return title === undefined
    ? rows
    : rows.filter({ has: page.getByText(title, { exact: true }) })
}

// Deletes one thing for good that is in the trash.
export async function deleteForGood(page: Page, title: string): Promise<void> {
  await openTrash(page)
  const thing = inTrash(page, title)
  await thing.getByRole('button', { name: 'Delete for good' }).click()
  await thing.getByRole('button', { name: 'Yes, delete' }).click()
  await thing.waitFor({ state: 'detached' })
}

export async function emptyTrash(page: Page): Promise<void> {
  const trash = await openTrash(page)
  await trash.getByRole('button', { name: 'Empty trash' }).click()
  await trash.getByRole('button', { name: 'Yes, empty' }).click()
}
