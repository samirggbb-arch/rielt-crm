// load-tests/k6/scenarios/crm-write-staging-only.js
// Group E — controlled writes. STAGING ONLY.
//
// Hard-blocked on production by requireNotProductionForWrites() (see config.js).
// Every write payload carries `[loadtest] RUN_ID …` in a notes/description field
// so the owner can clean up afterwards. See README "Cleanup notes".
//
// Scope:
//   - POST /api/clients   (CreateClientSchema requires fullName, phone, email, status)
//   - POST /api/tasks     (CreateTaskSchema requires title; description optional)
//
// Out of scope (intentionally):
//   - delete anything (no DELETE wrapper in utils/http.js).
//   - PATCH /:id/status (staging side-effect cascade) — first runs are create-only.
//   - properties/import — chains into Avito-style flows; reserved for AVITO-INTEGRATION-SMOKE-1.
//   - rent-action / showings / property creation with photos — too side-effecty for first runs.

import { sleep, fail } from 'k6'
import { API_BASE_URL, RUN_ID, requireNotProductionForWrites, loadtestTag } from '../config.js'
import { postJson, checkResponse } from '../utils/http.js'

let _safetyChecked = false

function ensureSafety() {
  if (_safetyChecked) return
  // Throws if running against production or if ALLOW_STAGING_WRITES is not set.
  requireNotProductionForWrites()
  _safetyChecked = true
}

let _seq = 0
function nextSeq() {
  _seq += 1
  return `${RUN_ID}-${__VU}-${_seq}`
}

export function createClient() {
  ensureSafety()
  const seq = nextSeq()
  const payload = {
    fullName: `Loadtest Client ${seq}`,
    // Phones are loose-shape strings in CreateClientSchema (min 1, max 32). Use a clearly
    // synthetic prefix so any monitoring/search can flag-and-skip these.
    phone: `+70000000000`,
    email: `loadtest+${seq}@example.invalid`,
    status: 'Warm',
    notes: loadtestTag(`client ${seq}`),
  }
  const res = postJson(`${API_BASE_URL}/clients`, payload, {
    tags: { name: 'POST /api/clients' },
  })
  if (res.status === 401) fail('[loadtest-auth] POST /api/clients 401')
  checkResponse(res, 'POST /api/clients', 201)
  sleep(1)
}

export function createTask() {
  ensureSafety()
  const seq = nextSeq()
  const payload = {
    title: `Loadtest task ${seq}`,
    description: loadtestTag(`task ${seq}`),
    priority: 'low',
  }
  const res = postJson(`${API_BASE_URL}/tasks`, payload, {
    tags: { name: 'POST /api/tasks' },
  })
  if (res.status === 401) fail('[loadtest-auth] POST /api/tasks 401')
  checkResponse(res, 'POST /api/tasks', 201)
  sleep(1)
}

// TODO (BACKEND-LOAD-TEST-RUN-1 follow-up): once RUN-1 has a green baseline + staging
// cleanup query is in place, optionally add createDeal()/createProperty() here. Both
// would need owner sign-off because they touch larger staging fixtures.
//
//   - createDeal — would need clientId from a prior createClient(); CreateDealSchema requires
//     amount + currency + dealType. Keep amount tiny + currency RUB; tag dealType-agnostic notes.
//   - createProperty — would need address + propertyType + dealType + price. NEVER call
//     POST /api/properties/import in load tests — that chains into Avito-style flows.

export function crmWriteStagingOnly() {
  createClient()
  createTask()
}
