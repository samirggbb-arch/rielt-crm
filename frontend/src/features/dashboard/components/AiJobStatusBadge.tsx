import type { AiJobStatusValue } from '@/api/ai'
import { describeAiJobStatus } from './aiJobStatus'

// FRONTEND-STATUS-1 — small reusable badge for an AI Runtime job status.
// Presentation only: renders the safe Russian label + tone for a job status.
// No API calls, no provider references.
export function AiJobStatusBadge({ status, className }: { status: AiJobStatusValue; className?: string }) {
  const ui = describeAiJobStatus(status)
  return (
    <span className={`ai-job-badge ai-job-badge-${ui.tone}${className ? ` ${className}` : ''}`}>
      <span className="ai-job-badge-dot" aria-hidden="true" />
      {ui.label}
    </span>
  )
}

export default AiJobStatusBadge
