# Performance evaluation plan

## MOD-02.01 measurement protocol

Measure PERF-004 against synthetic PostgreSQL 18 data. Record exact scale, hardware, pool limits and any reduction from 100k identities and 500k observations. Compare history, active slot, eligibility, scope and stream paths with EXPLAIN (ANALYZE, BUFFERS). Measure at least three warm groups of 30 lookups per path, separate cold startup, p50/p95/p99, throughput, pool acquisition and lock waits. Include index bytes, write time and buffer use. Target local p95 ≤100 ms. Store actual timings separately from deterministic CI assertions. Stop if contention violates a cap or fence.

## MOD-02.01 • PERF-004 local sample

SESSION-028 • 2026-12-21 • Windows, 8 logical CPUs, 7.78 GiB RAM, Node 26.15.1. Local Docker reported 3,984,199,680 bytes and 8 CPUs. PostgreSQL 18 capped at 512 MiB. Synthetic, single sequential reader with pool max 4, connection and statement timeouts 2 s. Cold connection 9 ms. Added 10,000 completed runs, 100,000 URLs and 500,000 run memberships across five runs, in batches of 500 URLs. Writes took 56,031 ms. History index 606,208 bytes. URL and membership indexes 23,920,640 and 40,796,160 bytes, total URL and membership relations including indexes 124,461,056 bytes. Node sampler CPU user/system 281/172 ms, final RSS 79,245,312 bytes. No server CPU or soak claim.

EXPLAIN (ANALYZE, BUFFERS) before three groups of 30 warm reads per path. Times include pool acquisition. Buffers are shared hits/reads at the root. Rows are estimated/actual. The first two paths compare the same narrow synthetic table before and after indexing.

| Path | Plan | Rows | Buffers | p50/p95/p99 ms | Queries/s | Pool p95 ms |
|---|---|---|---|---|---|---|
| History baseline | Scan + sort | 50/50 | 128/0 | 4.460/5.475/6.875 | 219 | 0.065 |
| Same sample indexed | sample_order | 50/50 | 1/2 | 2.079/2.459/3.024 | 468 | 0.054 |
| History | run_history | 50/50 | 4/0 | 2.044/2.524/2.784 | 472 | 0.071 |
| Active | one_active_run | 1/1 | 2/0 | 1.718/2.169/2.319 | 569 | 0.039 |
| Eligibility | Scan + sort | 1/0 | 1/0 | 1.781/2.205/2.401 | 555 | 0.042 |
| Window | Scan + sort | 1/1 | 1/0 | 1.742/2.178/2.544 | 571 | 0.047 |
| Checkpoint | Scan | 1/1 | 1/0 | 1.568/2.009/2.439 | 630 | 0.033 |
| URL | Unique profile and URL | 1/1 | 4/0 | 1.625/2.238/2.770 | 588 | 0.032 |

Scope lock round trips ranged from 0.74 to 9.16 ms over seven acquisitions including contention. No cap overrun or loser residue. All sampled p95 values were within 100 ms. Eligibility has three disabled synthetic connections, windows three rows and checkpoints one row. One-block scans here do not establish larger-scale performance. Repeat under representative concurrent repository load before deployment. See [isolated command](testing.md).

SESSION-025 • PH-01 local build with access protection, Node 26.15.1 and disposable Docker services. Production API startup 474 ms. Across 90 sequential liveness calls client p50/p95 measured 3.13/4.86 ms and event loop lag p95/p99 measured 16.20/19.07 ms. These samples cover liveness only. They do not estimate login or hosted latency.

SESSION-018 • Windows, 8 logical CPUs, about 7.8 GiB RAM, Node 26.15.1 compiled API on feature/ph01-initialize at 1a40c8e plus local edits. One process, PostgreSQL 18 and Redis 8 local Compose. No external traffic. Latest 90 sequential GET /api/health requests at 340 ms spacing, zero errors. Startup 363 ms including polling. Request p50 1.90 ms and p95 5.01 ms. At 30 s, 1,908 loop samples at 10 ms resolution, p95 16.21 ms, p99 16.94 ms. RSS 89,452,544 bytes. CPU user/system 437/171 ms. Earlier sample p95/p99 loop 16.21/17.37 ms. Within §33 loop targets for local liveness only. No worker or scan load. Full gate blocked on missing SQL.

SESSION-017 • One Windows Node 26.15.1 smoke sample reached API liveness after 336 ms with isolated PostgreSQL and Redis, including polling. Four concurrent readiness requests returned 200. No percentile claim. API samples event loop delay p95 and RSS every 30 s. A sustained baseline and recovery measurements remain open.

PERF-001 through PERF-007 • TEST-004 is plan review only. All figures are provisional estimates or §33 targets. No measurements of the application exist.

## Reference and capacity

Reference LOCAL Windows machine reports 8 logical processors and 8,349,466,624 bytes physical RAM (7.78 GiB). Measure available headroom, Docker limits and storage before tests. One API and worker, proposed pool maxima 5 + 5 plus two administrative connections only if supported. Reserve capacity for leases, monitoring, migrations, OS, DB and Redis. Start CPU isolation pool at one. Reduce pools on constrained tiers.

Assume 11 eligible fixture sites × 3 queries × 2 pages = 66 pages before retries. At 10 × 10 that becomes 1,100, clipped by 300 reservations including retries and ambiguous attempts. With 10% held for retries plan 270 initial attempts at cap. Illustrative 10 hits/page gives up to 3,000 observations in that fixture, valid yield unknown. Assuming 1 KiB/observation implies about 2.93 MiB before identities, indexes, WAL and snapshots. At one such run/day allow about 88 MiB/month just for observations.

Throughput ≤ min(verified provider rate, concurrency / mean service seconds, DB page capacity). Assume 0.8 s mean, 1 s p95 external, 20 ms local parse and page commit for modeling only. Three slots at 0.82 s imply about 3.66 pages/s or 82 s for 300 calls before pacing and dependencies. At two parallel generation slots and hypothetical 1 s/site add six waves for 11 sources. Add actual waits, export and publication to time-to-workbook. Measure independent email acceptance separately. Compare first useful coverage to deeper yield.

| Profile | Trial resource envelope, subject to actual limits | 30-day risk |
|---|---|---|
| LOCAL | Model 2 cores and 4 GiB combined service budget, ≤2.8 GiB steady RSS | Disk and Docker headroom, no jobs during sleep |
| FREE_DEMO | Trial 256 MiB API and 512 MiB outbound local worker, reduce pools to 2 each where required | 10 MiB/blob × 30 = 300 MiB before DB overhead. Establish aggregate cap and retention dry run. |
| FULL_VM | Model 2 cores, 4 GiB for stack, ≤2.8 GiB steady RSS | 1,440 core-hours and 2,880 GiB-hours plus volume, backups, egress and DNS |
| MANAGED_ALWAYS_ON | Model 1 core and 1 GiB per Node process, DB and Redis separate | 720 h each plus managed compute, storage and transfer at approved price |

At a continuous 0.25 CU a database consumes 180 CU-hours/month. One billed Redis command every 5 s alone is 518,400/month. Reconciliation every 30 s means 86,400 ticks, cron every minute 43,200. These are frequencies, not measured command counts. Count Lua, blocking clients, delayed work, pub/sub, reconnects and idle polling. See [plan limits](feasibility.md). Never slow required recovery to disguise a cost overrun.

## Campaign and targets

Use production build, isolated migrated PostgreSQL and Redis, synthetic data, deterministic mocks only. Record versions, commit, host, limits, topology, device/network, seeds, process counts, C, duration and samples. Separate cold/warm, client/server/provider, API/worker. UTC persistence and monotonic durations. Repeat matched baseline/candidate at least three times where practical. Report variability and flag weak percentile samples. No load against third parties. Optional approved live sample stays separate.

| Scenario | Workload and acceptance |
|---|---|
| Idle/cold | Startup and 30 min idle, API asleep and worker reconnect. Measure readiness, lag and extrapolate idle cost. |
| Functional | 3 × 2 × 2, correct hits and durable checkpoints. Warm 202 p95 ≤1 s. |
| Normal scan | Up to 11 sites, 300 reservations, 0.5–1 s mocks with duplicates and empties. Compare C=1,3,5,10 within limits. First URL p50/p95, target ≤5 s from search on successful fixture. Pages/s, URLs/s, coverage time, new/reservation, total duration. |
| Growth | 100k identities, 500k hits. Record scale downs. Hot reads p95 ≤100 ms, plans, buffers, locks, waits, write and storage cost. |
| Interaction | Five authenticated clients, 50-row lists and progress during scan/export. p95 ≤300 ms, p99 ≤750 ms. UI LCP ≤2.5 s warm, refresh 2–5 s. |
| Peak | Max allowed parse, 5k workbook plus upper-bound fixture. Verified publish ≤15 s for 5k excluding mail. Compare isolation. Include base64 expansion about 4/3. |
| Outage | 429, failover, slow 5xx, timeout, shared quota, DB/Redis loss, crash, cancel and replay. Observe 30 s reconciliation, minute recovery and 10/60 s heartbeat/lease drift. |
| Stress and soak | Increase synthetic demand under fixed caps to safe saturation, repeat 30–60 min. Drain on high waits or memory. No OOM, sustained growth or missed renewals. |
| Adversarial | Combine [negative tests](security.md) with bounded authorized load. Zero unauthorized access, key leaks, lost committed pages, duplicate active runs and overshoot. |

Measure perf_hooks delay resolution and utilization, API p95/p99 ≤20/100 ms and worker ≤50/200 ms, CPU, GC, heap, RSS, pool and queue wait, stage throughput, errors and Redis latency. Investigate repeated >15% p95 increase or throughput loss or >20% peak RSS increase. Invariants block release. Change targets only with evidence and owner approval. Plan separate npm run verify:performance outside noisy unit CI.

| ID | Scenario | Env/fixture | Baseline | Candidate | p50/p95/p99 | Throughput | CPU/RSS/DB/Redis | Assertions | Result | Evidence | Next |
|---|---|---|---|---|---|---|---|---|---|---|---|
| PERF-003 | Foundation | LOCAL | SESSION-019 | — | Request 2.78/5.01/— ms | 90 sequential at 340 ms spacing | 593 ms CPU, 97,394,688 B RSS, DB and Redis ready | Startup 381 ms, loop p95/p99 16.17/16.33 ms | PASS local sample | TEST-009 compiled API, 30 s, 1917 loop samples at 10 ms | Recheck under worker load |

## REV-005 provider experiments

[§15.3 Search Providers](../MASTER_DEVELOPMENT/business_rules/search_provider_configuration.md) §§15.3.5–8 extend the baselines. Page estimates above assume one synchronous action per page before amplification. Compare identical frozen plans at allowed concurrency 1/3/5/10 with one, several and all routes disabled, shared-account contention, cold and warm pools, delayed polls, slow primaries, fallback overlap and a Redis interruption. Hold HTTP cap 300 and resource limits fixed. Test two workers against one shared permit. Run simultaneous API edits and independent maintenance and delivery.

Record p50/p95/p99 request, operation, queue, run, reservation, lock, failover and recovery times, event-loop delay, memory, CPU, socket reuse, permitted cache hits, query plans, worker saturation and delayed queue depth. Report valid and distinct URLs per HTTP attempt, duplicates per observation, HTTP actions per completed operation and unknowns per dispatch. Break out tokens, credits, records and confirmed, estimated and uncertain costs in native units. Use existing §33 thresholds, no cap overshoot, stale dispatch or lost observation. Profile optional SearXNG separately with bounded CPU and RAM. No assumed minimum or benchmark result. Keep live evidence separately authorized and labeled.
