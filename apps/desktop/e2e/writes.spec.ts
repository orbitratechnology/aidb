import type { Page } from '@playwright/test'
import { calls, expect, failHeld, open, release, script, test } from './support'

// Writes from the interface: every change is planned by the core, reviewed, and applied only
// when the user approves it. Nothing may look saved or applied before the core says so; a
// refusal, a rollback or an unknown outcome is reported and leaves the edits in place.

test.use({ viewport: { width: 1440, height: 900 } })

const ORDERS = '/data/public/orders'

/** Edits order 2's note in the grid and opens the review. */
async function editAndReview(page: Page, note = 'Leave at the front desk') {
  await page.getByRole('row', { name: /^2 2 7/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click()
  await page.getByRole('textbox', { name: 'note text' }).fill(note)
  await page.getByRole('button', { name: 'Keep changes' }).click()
  // The row's details come back after editing; close them to reach the table again.
  await expect(page.getByRole('dialog', { name: 'Edit id = 2' })).toBeHidden()
  const details = page.getByRole('dialog', { name: 'Row 2' })
  await expect(details).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  await expect(page.getByRole('region', { name: 'Unsaved changes' })).toContainText(
    '1 unsaved change',
  )
  await page.getByRole('button', { name: 'Review and save' }).click()
  const review = page.getByRole('dialog', { name: 'Review changes' })
  await expect(review.getByRole('list', { name: 'Changes' })).toContainText(note)
  return review
}

test('an edit is saved only once the core has applied it', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  const review = await editAndReview(page)

  // The core planned exactly the edit: order 2's note, addressed by its key.
  const [planned] = await calls(page, 'preview_data_change')
  expect(planned?.changes).toEqual([
    expect.objectContaining({
      kind: 'update',
      table: { schema: 'public', name: 'orders' },
      set: [{ column: 'note', value: 'Leave at the front desk' }],
      filters: expect.arrayContaining([{ column: 'id', operator: 'equals', value: '2' }]),
    }),
  ])

  await script(page, 'apply_data_change', { kind: 'hold' })
  await review.getByRole('button', { name: 'Save 1 change' }).click()
  // While the core works: still open, nothing reported as saved, the edit still pending (behind
  // the dialog, so outside the accessibility tree for now).
  await expect(review.getByRole('button', { name: 'Save 1 change' })).toBeDisabled()
  await expect(review.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  await expect(page.getByText(/^Saved\./)).toHaveCount(0)
  await expect(
    page.getByRole('region', { name: 'Unsaved changes', includeHidden: true }),
  ).toContainText('1 unsaved change')

  await release(page, 'apply_data_change')
  await expect(page.getByText('Saved. 1 row written.')).toBeVisible()
  await expect(review).toBeHidden()
  await expect(page.getByRole('region', { name: 'Unsaved changes' })).toHaveCount(0)
  expect(await calls(page, 'apply_data_change')).toEqual([
    expect.objectContaining({
      approvalId: '6f1c2a40-0000-4000-8000-0000000000e1',
      confirmation: null,
    }),
  ])
})

test('a refused save reports why and keeps the edits', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  const review = await editAndReview(page)
  await script(page, 'apply_data_change', { kind: 'hold' })
  await review.getByRole('button', { name: 'Save 1 change' }).click()
  await failHeld(page, 'apply_data_change', 'The approval expired. Review the changes again.')

  await expect(review.getByText('Not saved')).toBeVisible()
  await expect(review.getByText('The approval expired. Review the changes again.')).toBeVisible()
  await expect(page.getByText(/^Saved\./)).toHaveCount(0)
  await review.getByRole('button', { name: 'Close' }).first().click()
  await expect(page.getByRole('region', { name: 'Unsaved changes' })).toContainText(
    '1 unsaved change',
  )
})

test('a rolled-back save says nothing was written', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  const review = await editAndReview(page)
  await script(page, 'apply_data_change', {
    kind: 'value',
    value: {
      status: 'rolled_back',
      rowsAffected: null,
      message: 'Row id = 2 changed since the preview.',
    },
  })
  await review.getByRole('button', { name: 'Save 1 change' }).click()

  await expect(review.getByText('Nothing was saved')).toBeVisible()
  await expect(review.getByText('Row id = 2 changed since the preview.')).toBeVisible()
  await expect(review.getByRole('button', { name: 'Review again' })).toBeVisible()
  await expect(page.getByText(/^Saved\./)).toHaveCount(0)
})

test('an unknown outcome is reported and the rows are reloaded', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  const review = await editAndReview(page)
  await script(page, 'apply_data_change', {
    kind: 'value',
    value: {
      status: 'uncertain',
      rowsAffected: null,
      message: 'The connection dropped while committing. Check the rows before trying again.',
    },
  })
  await review.getByRole('button', { name: 'Save 1 change' }).click()

  await expect(review.getByText('The outcome is unknown')).toBeVisible()
  await expect(page.getByText(/^Saved\./)).toHaveCount(0)
  const reads = (await calls(page, 'read_table_page')).length
  await review.getByRole('button', { name: 'Close and reload rows' }).click()
  await expect(review).toBeHidden()
  await expect
    .poll(async () => (await calls(page, 'read_table_page')).length)
    .toBeGreaterThan(reads)
})

test('a row that changed since it was loaded cannot be saved', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  // The core finds no row with the loaded values any more.
  const [, review] = await Promise.all([
    script(page, 'preview_data_change', {
      kind: 'value',
      value: {
        approvalId: '6f1c2a40-0000-4000-8000-0000000000e2',
        changes: [
          {
            kind: 'update',
            table: { schema: 'public', name: 'orders' },
            statement: 'UPDATE public.orders SET note = $1 WHERE id = $2',
            rows: 0,
            before: null,
            after: null,
          },
        ],
        rows: 0,
        risk: 'R2',
        approval: 'apply',
        reasons: [],
        confirmation: null,
        expiresAt: '2099-01-01T00:00:00Z',
      },
    }),
    editAndReview(page),
  ])
  await expect(review.getByText('A row changed after it was loaded')).toBeVisible()
  await expect(review.getByRole('button', { name: 'Save 1 change' })).toBeDisabled()
})

test('production changes need the database name typed', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'production-writes' })
  const review = await editAndReview(page)
  const save = review.getByRole('button', { name: 'Save 1 change' })
  const name = review.getByRole('textbox', { name: 'Type shop to confirm' })

  await expect(review.getByText('Environment: Production')).toBeVisible()
  await expect(save).toBeDisabled()
  await name.fill('shopp')
  await expect(save).toBeDisabled()
  await name.fill('shop')
  await expect(save).toBeEnabled()
  await save.click()

  await expect(page.getByText('Saved. 1 row written.')).toBeVisible()
  expect(await calls(page, 'apply_data_change')).toEqual([
    expect.objectContaining({ confirmation: 'shop' }),
  ])
})

test('closing the review declines what the core held, and keeps the edits', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  const review = await editAndReview(page)
  await expect(review.getByRole('button', { name: 'Save 1 change' })).toBeEnabled()
  await review.getByRole('button', { name: 'Cancel' }).click()

  await expect(review).toBeHidden()
  await expect
    .poll(() => calls(page, 'cancel_data_change'))
    .toEqual([{ approvalId: '6f1c2a40-0000-4000-8000-0000000000e1' }])
  expect(await calls(page, 'apply_data_change')).toEqual([])
  await expect(page.getByRole('region', { name: 'Unsaved changes' })).toContainText(
    '1 unsaved change',
  )
})

test('deleting a row is marked, reviewed as a delete, and saved', async ({ page }) => {
  await open(page, ORDERS, { scenario: 'writable' })
  await page.getByRole('row', { name: /^3 3 14/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()
  const details = page.getByRole('dialog', { name: 'Row 3' })
  await expect(details).toContainText('Marked for deletion')
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  await page.getByRole('button', { name: 'Review and save' }).click()

  const review = page.getByRole('dialog', { name: 'Review changes' })
  const [planned] = await calls(page, 'preview_data_change')
  expect(planned?.changes).toEqual([expect.objectContaining({ kind: 'delete' })])
  await review.getByRole('button', { name: 'Save 1 delete' }).click()
  await expect(page.getByText('Saved. 1 row written.')).toBeVisible()
})

test.describe('a change the assistant proposed', () => {
  test('waits on Changes until applied, and is reported applied only when the core confirms', async ({
    page,
  }) => {
    await open(page, '/changes', { scenario: 'proposal' })
    const card = page.getByRole('listitem').filter({ hasText: 'Change proposed by the assistant' })
    await expect(card).toContainText('Waiting for you')
    await card.getByRole('button', { name: 'Review' }).click()

    const review = page.getByRole('dialog', { name: 'Review the assistant’s change' })
    await expect(review).toContainText('Call before delivery')
    const apply = review.getByRole('button', { name: 'Apply 1 change' })
    await expect(apply).toBeDisabled()
    await review.getByRole('textbox', { name: 'Type shop to confirm' }).fill('shop')

    await script(page, 'apply_data_change', { kind: 'hold' })
    await apply.click()
    await expect(apply).toBeDisabled()
    await expect(page.getByText(/^Applied\./)).toHaveCount(0)
    await expect(
      page
        .getByRole('listitem', { includeHidden: true })
        .filter({ hasText: 'Change proposed by the assistant' }),
    ).toContainText('Waiting for you')

    await release(page, 'apply_data_change')
    await expect(page.getByText('Applied. 1 row written.')).toBeVisible()
    // Applied changes leave the list of what waits.
    await expect(page.getByText('Nothing waits for review')).toBeVisible()
    expect(await calls(page, 'apply_data_change')).toEqual([
      expect.objectContaining({ confirmation: 'shop' }),
    ])
  })

  test('can be declined once the core confirms, and nothing is written', async ({ page }) => {
    await open(page, '/changes', { scenario: 'proposal' })
    await script(page, 'cancel_data_change', { kind: 'hold' })
    const card = page.getByRole('listitem').filter({ hasText: 'Change proposed by the assistant' })
    await card.getByRole('button', { name: 'Review' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Decline' }).click()

    // Still deciding: the review stays open and nothing reads as declined.
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Decline' })).toBeDisabled()
    await expect(page.getByText('Declined. Nothing was written.')).toHaveCount(0)

    await release(page, 'cancel_data_change')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(
      page
        .getByRole('region', { name: /Notifications/ })
        .getByText('Declined. Nothing was written.'),
    ).toBeVisible()
    await expect(page.getByText('Nothing waits for review')).toBeVisible()
    await expect(card).toHaveCount(0)
    expect(await calls(page, 'cancel_data_change')).toEqual([
      { approvalId: '6f1c2a40-0000-4000-8000-0000000000e1' },
    ])
    expect(await calls(page, 'apply_data_change')).toEqual([])
  })
})

test('a read-only connection offers no way to change rows', async ({ page }) => {
  await open(page, ORDERS)
  await expect(page.getByRole('button', { name: 'Add row' })).toHaveCount(0)
  await page.getByRole('row', { name: /^2 2 7/ }).click()
  const details = page.getByRole('dialog')
  await expect(details).toContainText('This connection is read-only')
  await expect(details.getByRole('button', { name: 'Edit' })).toHaveCount(0)
})

test.describe('a CSV import', () => {
  async function openImport(page: Page) {
    await open(page, ORDERS, { scenario: 'writable' })
    await page.getByRole('button', { name: 'Import CSV' }).click()
    const dialog = page.getByRole('dialog', { name: 'Import into public.orders' })
    await expect(dialog.getByRole('region', { name: 'File' })).toContainText('new-orders.csv')
    return dialog
  }

  test('is checked, then imported only once the core has applied it', async ({ page }) => {
    const dialog = await openImport(page)
    await expect(dialog.getByRole('button', { name: /^Import / })).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Check the import' }).click()

    // The core checked the mapping the dialog suggested: file column → table column.
    const [checked] = await calls(page, 'preview_csv_import')
    expect(checked?.request).toEqual(
      expect.objectContaining({
        mapping: [
          { fileColumn: 0, column: 'customer_id' },
          { fileColumn: 1, column: 'total' },
          { fileColumn: 2, column: 'note' },
        ],
      }),
    )
    const result = dialog.getByRole('region', { name: 'Checked import' })
    await expect(result).toContainText('3 rows will be added')

    await script(page, 'apply_data_change', { kind: 'hold' })
    await dialog.getByRole('button', { name: 'Import 3 rows' }).click()
    await expect(dialog.getByRole('button', { name: 'Import 3 rows' })).toBeDisabled()
    await expect(page.getByText(/^Imported/)).toHaveCount(0)

    await release(page, 'apply_data_change')
    await expect(page.getByText('Imported 3 rows.')).toBeVisible()
    await expect(dialog).toBeHidden()
    expect(await calls(page, 'apply_data_change')).toEqual([
      expect.objectContaining({ approvalId: '6f1c2a40-0000-4000-8000-0000000000e3' }),
    ])
    // The core stops holding the file once the dialog closes.
    await expect.poll(() => calls(page, 'close_csv_import')).toHaveLength(1)
  })

  test('with problems cannot be imported, and says what to fix', async ({ page }) => {
    const dialog = await openImport(page)
    await script(page, 'preview_csv_import', {
      kind: 'value',
      value: { problems: ['Row 2: total is “abc”, which is not a number.'], ready: null },
    })
    await dialog.getByRole('button', { name: 'Check the import' }).click()

    await expect(dialog.getByText('Row 2: total is “abc”, which is not a number.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: /^Import \d/ })).toHaveCount(0)
    expect(await calls(page, 'apply_data_change')).toEqual([])
  })

  test('cancelled writes nothing and releases the file', async ({ page }) => {
    const dialog = await openImport(page)
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    await expect(dialog).toBeHidden()
    await expect.poll(() => calls(page, 'close_csv_import')).toHaveLength(1)
    expect(await calls(page, 'apply_data_change')).toEqual([])
  })
})

test.describe('a migration', () => {
  async function openApply(page: Page) {
    await open(page, '/migrations', { scenario: 'writable' })
    await page.getByRole('button', { name: 'Compare' }).click()
    const diff = page.getByRole('region', { name: 'schema public compared with schema staging' })
    await expect(diff.getByRole('alert')).toContainText('1 step deletes data')
    const steps = diff.getByRole('list', { name: 'Steps' })
    await expect(steps).toContainText('Add column orders.gift_note')
    await expect(steps).toContainText('Remove table old_ordersRemoveRisk R4Data loss')
    await diff.getByRole('button', { name: 'Review and apply…' }).click()
    return page.getByRole('dialog', { name: 'Apply the migration' })
  }

  test('that deletes data needs the loss accepted and the name typed', async ({ page }) => {
    const dialog = await openApply(page)
    const apply = dialog.getByRole('button', { name: 'Apply migration' })
    const accept = dialog.getByRole('checkbox', { name: 'I accept that these steps delete data' })
    const name = dialog.getByRole('textbox', { name: 'Type shop to confirm' })

    await expect(dialog.getByRole('alert')).toContainText('Remove table old_orders')
    await expect(apply).toBeDisabled()
    await name.fill('shop')
    await expect(apply).toBeDisabled()
    await accept.check()
    await expect(apply).toBeEnabled()
    await name.fill('shopx')
    await expect(apply).toBeDisabled()
    expect(await calls(page, 'apply_migration')).toEqual([])
  })

  test('is reported applied only once the core has applied and checked it', async ({ page }) => {
    const dialog = await openApply(page)
    await dialog.getByRole('checkbox', { name: 'I accept that these steps delete data' }).check()
    await dialog.getByRole('textbox', { name: 'Type shop to confirm' }).fill('shop')

    await script(page, 'apply_migration', { kind: 'hold' })
    await dialog.getByRole('button', { name: 'Apply migration' }).click()
    // While the core runs it: busy, no way out, nothing reported as applied.
    await expect(dialog.getByRole('button', { name: 'Applying…' })).toBeDisabled()
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    await expect(dialog.getByText('Applied', { exact: true })).toHaveCount(0)

    await release(page, 'apply_migration')
    await expect(dialog.getByText('Applied', { exact: true })).toBeVisible()
    await expect(dialog).toContainText('Comparing again found no differences.')
    expect(await calls(page, 'apply_migration')).toEqual([
      expect.objectContaining({
        approvalId: '6f1c2a40-0000-4000-8000-0000000000e4',
        confirmation: 'shop',
        acceptDataLoss: true,
      }),
    ])
  })

  test('that fails partway says how far it got', async ({ page }) => {
    const dialog = await openApply(page)
    await dialog.getByRole('checkbox', { name: 'I accept that these steps delete data' }).check()
    await dialog.getByRole('textbox', { name: 'Type shop to confirm' }).fill('shop')
    await script(page, 'apply_migration', {
      kind: 'value',
      value: {
        recordId: '6f1c2a40-0000-4000-8000-0000000000ca',
        status: 'failed',
        appliedSteps: 0,
        totalSteps: 2,
        failedStep: {
          number: 2,
          summary: 'Remove table old_orders',
          message: 'cannot drop table old_orders because other objects depend on it',
        },
        verification: 'not_run',
        remaining: 2,
        message: 'Step 2 failed, so the transaction was rolled back. Nothing changed.',
      },
    })
    await dialog.getByRole('button', { name: 'Apply migration' }).click()

    await expect(dialog.getByText('Rolled back: nothing changed')).toBeVisible()
    await expect(dialog).toContainText('“Remove table old_orders” failed.')
    await expect(dialog.getByText('Applied', { exact: true })).toHaveCount(0)
  })
})
