import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { logger } from '../utils/logger'
import { respondError } from '../utils/respond-error'
import {
  aiInsightCache,
  isAiRuntimeEnabled,
  WEEKLY_REPORT_SCOPE_TYPE,
  WEEKLY_REPORT_INSIGHT_TYPE,
} from '../services/ai-runtime'

// ─────────────────────────────────────────────────────────────────────────────
// AI insight READ controller (DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1)
//
// The user-facing cached read for the dashboard weekly_report widget. It is a
// PURE CACHE READ: it returns the safe AiInsightDto from the ai_insights cache
// and NEVER enqueues a job, calls a provider, or charges. Generation stays the
// explicit POST /api/ai/jobs path (gated + billed); this read is intentionally
// NOT gated by AI_RUNTIME_ENABLED so a user can still see their last cached
// report when the runtime is temporarily disabled — the response carries a
// `runtimeEnabled` flag so the UI disables the Generate/Refresh button.
//
// The DTO (toAiInsightDto) already strips every internal/secret field
// (sourceHash / chargedLedgerId / idempotencyKey / inputHash / lock+lease).
// ─────────────────────────────────────────────────────────────────────────────

export async function getDashboardWeeklyReport(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const dto = await aiInsightCache.getAiInsightReadState({
      userId: req.userId!,
      scopeType: WEEKLY_REPORT_SCOPE_TYPE,
      insightType: WEEKLY_REPORT_INSIGHT_TYPE,
    })
    // `runtimeEnabled` lets the widget disable Generate when the runtime is off,
    // while still showing any cached report. The cached read itself is always safe.
    return res.json({ ...dto, runtimeEnabled: isAiRuntimeEnabled() })
  } catch (err) {
    logger.error('Не удалось загрузить AI-отчёт дашборда', {
      error: err instanceof Error ? err.message : err,
    })
    return respondError(res, 500, 'Не удалось загрузить AI-отчёт')
  }
}
