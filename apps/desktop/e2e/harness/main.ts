// The test build's entry: Tauri's IPC mocks answer from fixtures, then the real app loads.
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks'
import { handler, send, type Scenario } from './core'

const params = new URLSearchParams(location.search)
const scenario = (params.get('scenario') ?? 'connected') as Scenario
const theme = params.get('theme') === 'dark' ? 'dark' : 'light'
// The theme the app paints its first frame with, as a saved preference would.
localStorage.setItem('aidb.theme', theme)
;(window as unknown as { __unhandled: string[] }).__unhandled = []
;(globalThis as unknown as { isTauri: boolean }).isTauri = true

/**
 * What a test can make a command do instead of answering at once: wait until the test releases
 * it, fail with a core error, or answer with a given value. A script applies to every later call
 * of the command (the development build runs some effects twice).
 */
export type Behavior =
  | { kind: 'hold' }
  | { kind: 'error'; error: { code: string; message: string; retryable: boolean } }
  | { kind: 'value'; value: unknown }

/** The fake core's controls, reached from tests through `window.__core` (see e2e/support.ts). */
export type CoreControl = {
  /** Every command the app sent, in order, with its arguments. */
  calls: Array<{ command: string; args: Record<string, unknown> }>
  scripts: Record<string, Behavior>
  /**
   * Calls held by a `hold` script, by command: send progress through the channel the app
   * passed (if any), then release with the usual answer or a value, or fail.
   */
  held: Record<
    string,
    {
      emit: (message: unknown) => void
      release: (value?: unknown) => void
      fail: (error: unknown) => void
    }
  >
}

const answer = handler(scenario, theme)
const core: CoreControl = { calls: [], scripts: {}, held: {} }
;(window as unknown as { __core: CoreControl }).__core = core

mockWindows('main')
mockIPC(
  (command, args) => {
    const input = (args ?? {}) as Record<string, unknown>
    // A plain copy: a channel argument becomes its `__CHANNEL__:id` string.
    core.calls.push({ command, args: JSON.parse(JSON.stringify(input)) })
    const script = core.scripts[command]
    if (script?.kind === 'error') return Promise.reject(script.error)
    if (script?.kind === 'value') return script.value
    if (script?.kind === 'hold') {
      // The progress channel, if the command takes one (`onEvent`).
      const channel = input.onEvent
      let next = 0
      return new Promise((resolve, reject) => {
        core.held[command] = {
          emit: (message) => {
            next = send(channel, [message], next)
          },
          release: (value) => {
            delete core.held[command]
            try {
              resolve(value === undefined ? answer(command, input) : value)
            } catch (error) {
              reject(error)
            }
          },
          fail: (error) => {
            delete core.held[command]
            reject(error)
          },
        }
      })
    }
    return answer(command, input)
  },
  { shouldMockEvents: true },
)

await import('../../src/main.tsx')
