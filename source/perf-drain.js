// ?perf pacing and timestamp reads. A timeout is not a GPU time.
// A timestamp of 0, a negative delta, or a multi-second spike is unresolved.

const WW_PERF_DRAIN_CAP_MS = 750;

// resolved is true only when onSubmittedWorkDone fulfilled.
// waitedMs is the wall time until that fulfillment. The cap is the hang bound.
const wwPerfWaitOut = { state: 'timeout', waitMs: 0 };
function wwPerfWait(resolved, waitedMs, capMs) {
  const cap = capMs > 0 ? capMs : WW_PERF_DRAIN_CAP_MS;
  const waited = waitedMs;
  if (resolved === true && waited >= 0 && waited < cap) {
    wwPerfWaitOut.state = 'resolved';
    wwPerfWaitOut.waitMs = waited;
    return wwPerfWaitOut;
  }
  wwPerfWaitOut.state = 'timeout';
  wwPerfWaitOut.waitMs = 0;
  return wwPerfWaitOut;
}

// Nanoseconds from a timestamp query pair. Null is not 0 ms of GPU work.
function wwPassMs(deltaNs) {
  if (typeof deltaNs !== 'bigint' && typeof deltaNs !== 'number') return null;
  if (typeof deltaNs === 'number' && !Number.isFinite(deltaNs)) return null;
  const ms = Number(deltaNs) / 1e6;
  if (!(ms > 0) || ms >= 10000) return null;
  return ms;
}

// names[i] pairs with deltas[i] (end minus begin). All-null is unresolved,
// never a frame that cost nothing.
const wwPassReadOut = { passes: {}, state: 'idle' };
function wwPassReads(names, deltas) {
  const passes = wwPassReadOut.passes;
  for (const k in passes) delete passes[k];
  let unresolved = 0;
  const n = names.length;
  for (let i = 0; i < n; i++) {
    const ms = wwPassMs(deltas[i]);
    passes[names[i]] = ms;
    if (ms == null) unresolved++;
  }
  let state = 'idle';
  if (n > 0) state = unresolved === n ? 'unresolved' : (unresolved ? 'partial' : 'resolved');
  wwPassReadOut.state = state;
  return wwPassReadOut;
}
