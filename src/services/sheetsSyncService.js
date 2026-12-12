// Non-blocking real-time trigger for the Supabase sheets-sync-worker Edge Function.
// Fires whenever users sign up/in/out, admin creates/updates products, or orders are placed/updated.

const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let inflight = false;
let pendingRetrigger = false;
let lastTriggeredAt = 0;

function postWorkerNow(reason) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;
  inflight = true;
  lastTriggeredAt = Date.now();

  fetch(`${SUPABASE_URL}/functions/v1/sheets-sync-worker`, {
    method: 'POST',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ trigger: reason || 'client_mutation' }),
  })
    .catch(() => {
      // Never block or surface errors to UI flows
    })
    .finally(() => {
      inflight = false;
      if (pendingRetrigger) {
        pendingRetrigger = false;
        setTimeout(() => postWorkerNow('coalesced_mutation'), 600);
      }
    });
}

/**
 * Triggers a non-blocking POST to `${VITE_SUPABASE_URL}/functions/v1/sheets-sync-worker`
 * with `Authorization: Bearer ${VITE_SUPABASE_ANON_KEY}`.
 */
export function triggerSheetsSync(reason = 'mutation') {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;

  if (inflight) {
    pendingRetrigger = true;
    return;
  }

  const elapsed = Date.now() - lastTriggeredAt;
  if (elapsed < 750) {
    pendingRetrigger = true;
    setTimeout(() => {
      if (!inflight && pendingRetrigger) {
        pendingRetrigger = false;
        postWorkerNow(reason);
      }
    }, 750 - elapsed);
    return;
  }

  postWorkerNow(reason);
}
