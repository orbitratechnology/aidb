// The assistant's progress: each step shows as the core reports it, the answer only once the
// task has finished, and Stop asks the core to cancel the task.
import { taskEvents, taskOutcome } from './harness/core'
import type { Page } from '@playwright/test'
import type { Behavior } from './harness/main'
import { calls, emit, expect, open, release, script, test } from './support'

const QUESTION = 'How many orders are there?'

/** Opens Ask with `ask_assistant` scripted, and sends the question. */
async function ask(page: Page, behavior: Behavior) {
  await open(page, '/ask')
  await script(page, 'ask_assistant', behavior)
  await page.getByRole('textbox', { name: 'Question' }).fill(QUESTION)
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
}

test('steps appear as the assistant reports them; the answer only when it finishes', async ({
  page,
}) => {
  await ask(page, { kind: 'hold' })
  await expect(page.getByText('Preparing the question')).toBeVisible()

  // Started, then a query that is still running.
  await emit(page, 'ask_assistant', taskEvents.slice(0, 3))
  await expect(page.getByText('Working')).toBeVisible()
  await expect(page.getByText('Count the orders')).toBeVisible()
  await expect(page.getByText('Running', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()

  // The query finished; nothing is answered yet.
  await emit(page, 'ask_assistant', taskEvents.slice(3, 5))
  await expect(page.getByText('1 row')).toBeVisible()
  await expect(page.getByText('There are 200,000 orders.')).toHaveCount(0)

  // The reply streams in while the task is still running, and is not marked as checked.
  await emit(page, 'ask_assistant', taskEvents.slice(5))
  await expect(page.getByText('There are 200,000 orders.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(page.getByText('Checked', { exact: true })).toHaveCount(0)

  // Finished: the core's checks are shown, and a new question can be asked.
  await release(page, 'ask_assistant')
  await expect(page.getByText('Checked', { exact: true })).toBeVisible()
  await expect(page.getByText('3 of 3 checks passed')).toBeVisible()
  await expect(page.getByText('There are 200,000 orders.')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeVisible()

  // The query in the answer opens in the editor.
  await page.getByRole('button', { name: 'Open in SQL editor' }).click()
  await expect(page).toHaveURL(/#\/sql/)
  await expect(page.getByText('SELECT count(*) AS orders FROM public.orders')).toBeVisible()

  const [request] = await calls(page, 'ask_assistant')
  expect(request?.request).toMatchObject({ question: QUESTION })
})

test('Stop asks the core to cancel; the task ends as the core reports', async ({ page }) => {
  await ask(page, { kind: 'hold' })
  await emit(page, 'ask_assistant', taskEvents.slice(0, 3))
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect
    .poll(() => calls(page, 'cancel_assistant_task'))
    .toEqual([{ taskId: taskOutcome.taskId }])

  // As the core does: the running step finishes as stopped, and the task claims nothing.
  const step = { ...taskOutcome.plan.steps[0]!, status: 'cancelled' as const, outcome: null }
  await emit(page, 'ask_assistant', [{ event: 'step_finished', index: 0, step }])
  await release(page, 'ask_assistant', {
    ...taskOutcome,
    status: 'cancelled',
    answer: '',
    plan: { ...taskOutcome.plan, steps: [step], verification: [] },
  })
  await expect(page.getByRole('button', { name: 'Count the orders Stopped' })).toBeVisible()
  await expect(page.getByTitle('You stopped this question.')).toHaveText('Stopped')
  await expect(page.getByText('checks passed')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeVisible()
})

test('a question the core refuses shows why', async ({ page }) => {
  await ask(page, {
    kind: 'error',
    error: { code: 'unavailable', message: 'The local model is not running.', retryable: true },
  })
  await expect(page.getByText('The question was not sent')).toBeVisible()
  await expect(page.getByText('The local model is not running.')).toBeVisible()
})
