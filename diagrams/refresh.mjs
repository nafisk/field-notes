import { setTimeout as wait } from 'node:timers/promises'
import { appendFile } from 'node:fs/promises'

// The Pages workflow owns the four-hour schedule. Limits here apply to one run.
export const policy = {
  attempts: 3, baseDelay: 500, maxDelay: 10000, workers: 12,
  feedTimeout: 12000, listingTimeout: 9000, restoreTimeout: 30000,
  maxBytes: 8 * 1024 * 1024, redirects: 4
}

export function httpError(status, after) {
  const delay = !after ? 0 : /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
  return Object.assign(Error('HTTP ' + status), {status, retryAfter: Math.max(0, delay || 0)})
}

// Only use literal diagnostics here. Playwright and HTTP errors can contain URLs or page content.
export class RefreshError extends Error {}

export function reason(error) {
  if (error instanceof RefreshError) return error.message
  if (Number.isInteger(error.status)) return 'HTTP ' + error.status
  if (['TimeoutError','AbortError'].includes(error.name)) return 'Request timed out'
  const code = error.cause?.code || error.code || error.message.match(/net::(ERR_[A-Z_]+)/)?.[1]
  if (typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,55}$/.test(code)) return code
  // XML parsing runs in the browser, where custom error classes are unavailable.
  const message = error.message.split('\n')[0].replace(/^page\.evaluate: Error: /, '')
  if (['Invalid feed XML','Unsupported XML entity declaration','fetch failed'].includes(message)) return message
  return error.name === 'SyntaxError' ? 'Invalid JSON' : 'Unexpected refresh failure'
}

export async function retry(request, sleep = wait, random = Math.random) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request()
    } catch (error) {
      const transient = error.status ? [408,425,429].includes(error.status) || error.status >= 500
        : /^(Request timed out|fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|UND_ERR_.*|ERR_(CONNECTION_.*|TIMED_OUT|NETWORK_CHANGED))$/.test(reason(error))
      const floor = error.retryAfter || 0
      if (!transient || attempt >= policy.attempts || floor >= policy.maxDelay) throw error
      const window = Math.min(policy.maxDelay - floor, policy.baseDelay * 2 ** (attempt - 1))
      await sleep(floor + Math.floor(random() * window))
    }
  }
}

export async function report(errors, summary, {GITHUB_OUTPUT, GITHUB_STEP_SUMMARY}, file) {
  if (summary) {
    console.log(summary)
    if (GITHUB_STEP_SUMMARY) await appendFile(GITHUB_STEP_SUMMARY, '### Engineering archive\n\n' + summary + '\n')
  }
  if (!errors.length) return
  const lines = errors.map(row => JSON.stringify(row) + '\n').join('')
  if (GITHUB_OUTPUT) {
    // A separate job owns the write token. No publisher data is interpreted as shell code.
    await appendFile(GITHUB_OUTPUT, 'failures=' + Buffer.from(lines).toString('base64') + '\n')
  } else await appendFile(file, lines)
}
