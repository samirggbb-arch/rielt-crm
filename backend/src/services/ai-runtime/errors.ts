// AI Runtime — typed errors (AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b)
//
// Follows the project convention (InsufficientCreditsError / AiBlockedError /
// TaskValidationError): extend Error, set a stable `.name`, expose minimal,
// non-internal context. Callers (future API layer) map these to HTTP statuses.

export class AiJobNotFoundError extends Error {
  constructor(public readonly jobId: string) {
    super(`AI job not found: ${jobId}`)
    this.name = 'AiJobNotFoundError'
  }
}

export class AiJobForbiddenError extends Error {
  constructor(public readonly jobId: string) {
    super(`AI job not owned by requester: ${jobId}`)
    this.name = 'AiJobForbiddenError'
  }
}

export class AiJobInvalidInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiJobInvalidInputError'
  }
}

export class AiJobInvalidTransitionError extends Error {
  constructor(
    public readonly from: string,
    public readonly to: string,
  ) {
    super(`Invalid AI job transition: ${from} -> ${to}`)
    this.name = 'AiJobInvalidTransitionError'
  }
}

export class AiJobAlreadyTerminalError extends Error {
  constructor(
    public readonly jobId: string,
    public readonly status: string,
  ) {
    super(`AI job ${jobId} is already terminal: ${status}`)
    this.name = 'AiJobAlreadyTerminalError'
  }
}

export class AiJobClaimConflictError extends Error {
  constructor(public readonly jobId: string) {
    super(`AI job claim conflict: ${jobId}`)
    this.name = 'AiJobClaimConflictError'
  }
}

// ─── Billing / ledger errors (AI-RUNTIME-LEDGER-INTEGRATION-1 / BL-198e) ────────
// Thrown by the billing layer. A future API/worker caller maps them to HTTP:
// AiJobInsufficientCreditsError → 402, AiJobBillingBlockedError → 403,
// AiJobBillingInvalidStateError → 409, AiJobNotBillableError → 400/no-op.

export class AiJobInsufficientCreditsError extends Error {
  constructor(
    public readonly jobId: string | null,
    public readonly cost: number,
    public readonly balance: number,
  ) {
    super(`Insufficient AI credits for ${jobId ? `job ${jobId}` : 'preflight'}: need ${cost}, have ${balance}`)
    this.name = 'AiJobInsufficientCreditsError'
  }
}

export class AiJobBillingBlockedError extends Error {
  constructor(
    public readonly userId: string,
    public readonly jobId?: string,
  ) {
    super(`AI billing blocked for user ${userId}${jobId ? ` (job ${jobId})` : ''}`)
    this.name = 'AiJobBillingBlockedError'
  }
}

export class AiJobNotBillableError extends Error {
  constructor(public readonly taskType: string) {
    super(`AI task type is not billable: ${taskType}`)
    this.name = 'AiJobNotBillableError'
  }
}

export class AiJobBillingInvalidStateError extends Error {
  constructor(
    public readonly jobId: string,
    public readonly status: string,
  ) {
    super(`Cannot charge AI job ${jobId} in state ${status} — only SUCCEEDED jobs are billable`)
    this.name = 'AiJobBillingInvalidStateError'
  }
}

// ─── AI Insight cache errors (AI-INSIGHTS-LAZY-CACHED-1 / BL-198k) ──────────────
// Thrown by the insight cache service on an invalid scope/type at the boundary.
// A future API layer maps these to 400.

export class AiInsightInvalidScopeError extends Error {
  constructor(public readonly scopeType: string) {
    super(`Invalid AI insight scope type: ${scopeType}`)
    this.name = 'AiInsightInvalidScopeError'
  }
}

export class AiInsightInvalidTypeError extends Error {
  constructor(public readonly insightType: string) {
    super(`Invalid AI insight type: ${insightType}`)
    this.name = 'AiInsightInvalidTypeError'
  }
}

// ─── Task-runner errors (AI-RUNTIME-WEEKLY-REPORT-RUNNER-1) ─────────────────────
// Raised by a real AI task runner. The worker maps them to a retryable/terminal
// job failure; charging never happens on failure.

export class AiTaskInvalidOutputError extends Error {
  /**
   * A SAFE, content-free reason token for ops/admin (e.g. `invalid_json`,
   * `missing_required_field:summary`, `top_level_array`). It NEVER contains the
   * raw provider output, prompt, or PII — only the validation failure category.
   */
  public readonly reason: string
  constructor(public readonly taskType: string, reason = 'invalid provider output') {
    super(`AI task ${taskType}: ${reason}`)
    this.name = 'AiTaskInvalidOutputError'
    this.reason = reason
  }
}

export class AiTaskContextError extends Error {
  constructor(public readonly taskType: string, message = 'failed to build task context') {
    super(`AI task ${taskType}: ${message}`)
    this.name = 'AiTaskContextError'
  }
}

// ─── Provider budget guard (KILL-SWITCH-1) ─────────────────────────────────────
// Thrown immediately BEFORE a provider call when the provider budget guard is
// enabled and the window spend limit is reached (or unknown + fail-closed). The
// runner maps it to a terminal, no-charge, no-insight-READY failure.

export class AiProviderBudgetExceededError extends Error {
  constructor(public readonly reason: string) {
    super(`AI provider budget guard blocked the call: ${reason}`)
    this.name = 'AiProviderBudgetExceededError'
  }
}
