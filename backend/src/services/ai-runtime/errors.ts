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
