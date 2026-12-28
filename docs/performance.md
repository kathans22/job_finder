# Performance evaluation plan

## MOD-04.01 • Website editor bounds

The browser requests ten sources per page and stores cursor history in memory. It discards inactive pages, cancels obsolete reads and allows one active editor operation. Search applies on submission. A successful mutation refreshes the list and authenticated status. The form bounds prefixes and scopes at 16 each and checks up to five examples of 2,048 characters each. The server's aggregate body limit still applies. Browser functional tests do not measure throughput.

## MOD-04.01 • SESSION-047 PERF-004

Windows, Intel i5-10300H, Node 26.15.1, npm 11.21.3 and disposable Docker PostgreSQL 18 / Redis 8. Original website-plans.mjs workload. Each path has one first request and three groups of 30. Five clients share a session for the 50-row list and detail, five database clients and one hostile-policy client. No website workload errors. Loop delay includes the local client and server. CPU is process time and RSS is sampled. This is a short synthetic measurement, not deployment capacity.

Round 1 deferred Windows Redis TCP_NODELAY, restoring the exact loopback peer. Round 2 also splits list validation into batches of at most eight without relaxing envelope or source validation. Focused commands used --database-only --plans, adding --legacy-upgrade in round 2. Full commands used JF_WEBSITE_PLANS=1 with npm.cmd run verify. The second full workload completed before a later unrelated queue checkpoint timeout. Its measurements do not certify the full suite.

| Revision and run | Path | First ms | p50 / p95 / p99 ms | Calls/s | CPU user + system ms | Peak RSS bytes | Loop p95 / p99 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 focused | db | 21.82 | 26.19 / 49.29 / 56.56 | 123 | 47 + 16 | 126619648 | 18.68 / 23.23 |
| 1 focused | list | 42.17 | 32.07 / 45.66 / 55.65 | 120.97 | 203 + 204 | 164048896 | 21.82 / 23.9 |
| 1 focused | detail | 32.76 | 13.68 / 21.21 / 37.01 | 286.15 | 187 + 110 | 165130240 | 15.1 / 21.2 |
| 1 focused | policy | 16.95 | 3.76 / 5.68 / 9.83 | 244.58 | 453 + 94 | 174383104 | 14.36 / 14.75 |
| 1 full | db | 17.55 | 17.49 / 37.23 / 47.13 | 168.21 | 188 + 0 | 113659904 | 18.69 / 22.94 |
| 1 full | list | 33.51 | 30.21 / 52.48 / 57.67 | 120.21 | 250 + 156 | 144883712 | 20.71 / 21.59 |
| 1 full | detail | 27.82 | 10.52 / 12.92 / 36.49 | 378.97 | 78 + 78 | 163749888 | 13.07 / 13.21 |
| 1 full | policy | 8.98 | 2.76 / 4.14 / 5.01 | 341.81 | 328 + 47 | 172371968 | 12.87 / 13.51 |
| 2 focused | db | 17.2 | 17.17 / 30.31 / 42.36 | 179.74 | 125 + 31 | 123019264 | 15.89 / 17.99 |
| 2 focused | list | 38.14 | 25.52 / 39.56 / 44.03 | 140.6 | 234 + 109 | 159207424 | 19.99 / 23.38 |
| 2 focused | detail | 23.35 | 9.12 / 11.77 / 31.74 | 430.78 | 157 + 62 | 162455552 | 11.27 / 12.89 |
| 2 focused | policy | 6.6 | 1.72 / 2.8 / 4.48 | 516.63 | 234 + 47 | 173047808 | 11.68 / 11.79 |
| 2 full | db | 16.39 | 18.29 / 31.86 / 41.59 | 172.68 | 125 + 16 | 113479680 | 16.42 / 21.04 |
| 2 full | list | 33.55 | 25.31 / 40.82 / 53.92 | 143.66 | 157 + 93 | 145874944 | 18.78 / 19.3 |
| 2 full | detail | 21.22 | 9.65 / 14.71 / 29.16 | 415.3 | 109 + 62 | 162840576 | 12.79 / 18.35 |
| 2 full | policy | 8.69 | 1.74 / 4.98 / 11.88 | 433.7 | 250 + 47 | 172306432 | 13.34 / 19.74 |

1 focused • pool ms [ 0.24, 26.99, 32.29 ]. plan Result 10.461 206 0. update Index Scan 165 257. lock ms [ 4.89, 10.42, 11.01 ] 18 commits, 72 stale.

1 full • pool ms [ 0.2, 15.81, 21.87 ]. plan Result 12.824 206 0. update Index Scan 165 257. lock ms [ 4.54, 9.09, 9.86 ] 18 commits, 72 stale.

2 focused • pool ms [ 0.19, 13.62, 17.75 ]. plan Result 8.843 206 0. update Index Scan 106 257. lock ms [ 4.55, 8.33, 8.74 ] 18 commits, 72 stale.

2 full • pool ms [ 0.19, 14.81, 18.42 ]. plan Result 9.303 206 0. update Index Scan 165 257. lock ms [ 4.59, 8.95, 9.07 ] 18 commits, 72 stale.

Pool and lock samples are p50/p95/p99 in ms. Read plan entries give node, actual ms, shared hits and reads. Update entries give scan, hits and WAL bytes for the rolled-back indexed write. Each run observed 18 winners and 72 stale writers. Round 2 met the 100 ms hot DB, 300/750 ms list and 20/100 ms loop targets in both runs. Full-run list p95 fell from 52.48 to 40.82 ms and loop p95 from 20.71 to 18.78 ms. Focused loop p95 was 19.99 ms, leaving little margin. Keep monitoring on a shared host. No UI LCP, long idle or production memory claim.

SESSION-043 • The focused isolation run and full gate both requested the website workload with JF_WEBSITE_PLANS=1. BLK-021 stopped execution before measurement. The earlier list loop p95 remains above budget and the effect of the optimization is unknown.

## MOD-04.01 • SESSION-042 partial measurements

Intel i5-10300H, 8 logical processors, Docker 29.6.2 with 8 CPUs and 3,984,199,680 bytes. Node 26.15.1 on Windows. Disposable PostgreSQL 18. Five clients sharing a session, 50-row list, first call then three groups of 30. CPU in milliseconds for the shared test process. RSS is sampled peak bytes. No request errors.

| Path | First ms | Warm p50/p95/p99 ms | Calls/s | User + system CPU ms | RSS | Loop p95/p99 ms |
|---|---:|---|---:|---|---:|---|
| DB page | 29.39 | 36.26 / 71.28 / 99.36 | 80.94 | 140 + 110 | 125792256 | 20.79 / 21.02 |
| HTTP list | 108.05 | 52.07 / 75.70 / 139.54 | 70.59 | 546 + 218 | 170291200 | 23.12 / 24.81 |
| HTTP detail | 45.66 | 19.81 / 26.52 / 62.85 | 197.57 | 329 + 110 | 167927808 | 14.66 / 15.85 |
| Hostile policy, one client | 14.33 | 3.55 / 7.10 / 9.45 | 226.07 | 438 + 790 | 172359680 | 15 / 18.37 |

Pool p50/p95/p99 0.35/33.98/44.24 ms. Lock 9.75/19.82/24.27 ms. Eighteen concurrent groups each committed once with four stale responses. EXPLAIN showed a function Result node, 206 hits and zero shared reads, and a rolled-back indexed update with 165 hits and 257 WAL bytes. DB p95 ≤100 ms and list p95/p99 ≤300/750 ms met. List loop p95 exceeded the 20 ms target. The test includes client work. Repeat after removing a duplicate page validation and adding the evaluation limit. BLK-021 stopped the repeat before measurement. Worker budgets unchanged. Warm UI LCP ≤2.5 s and deployment steady-state RSS remain unmeasured.

## MOD-03.01 • SESSION-034 approved targets

Repeat warm/cold production builds at least three times on the same host with a 30 min idle sample and bounded mock scan plus five authenticated polling clients. Record versions, CPU/RAM and limits, duration, sample sizes, throughput, p50/p95/p99, errors, queue delay beyond due, utilization and loop lag, RSS/heap, CPU, pool wait, plans, Redis sockets/commands, restart catch-up and 30-day extrapolation. Distinguish estimates, outages and short samples. API loop p95/p99 ≤20/100 ms, worker ≤50/200 ms, hot DB p95 ≤100 ms, proposed warm status ≤300/750 ms, steady combined RSS ≤70% of host allocation, zero missed lease renewal from CPU. Investigate repeated >15% latency or throughput regression and >20% RSS growth. Do not claim PH-03 performance from PH-02 samples.

## SESSION-038 • Local queue and owner status

Run node tests/foundation/isolated.mjs --queue-sample with the same local isolation as verify. The opt-in workload uses no live providers. Windows, Intel i5-10300H, 8 logical processors, 8,349,466,624 bytes RAM. Docker 29.6.2 reported 8 processors and 3,984,195,584 bytes. PostgreSQL 18 and Redis 8 have 512 and 256 MiB container limits. Node 26.15.1, npm 11.21.3, BullMQ 6.9.2, ioredis 5.11.1 and pg 8.23.1. Host shared with other applications. API statistics include the measuring harness and local client. Worker ran in a separate process. CPU figures are cumulative process time for the window. Delay columns give p50/p95/p99.

| Process and window | Elapsed s | Samples | Loop delay ms | Loop utilization | CPU ms | End RSS / heap MiB |
|---|---:|---:|---|---:|---:|---|
| API idle | 1800.319 | 113654 | 15.60 / 17.43 / 24.30 | 0.208% | 5359 | 36.58 / 26.60 |
| Worker idle | 1800.316 | 114289 | 15.60 / 17.29 / 23.35 | 0.392% | 9735 | 56.63 / 32.57 |
| API with local clients | 60.843 | 3901 | 15.57 / 16.38 / 19.04 | 1.060% | 798 | 57.20 / 28.69 |
| Worker with fixture jobs | 60.846 | 3927 | 15.56 / 16.52 / 19.96 | 0.872% | 672 | 71.84 / 28.14 |

Five concurrent clients shared the single owner session. Six waves at 10 s intervals produced 30 successes and zero HTTP failures over 60.49 s, 0.496 responses/s. Warm status p50/p95/p99 was 46.93/121.12/123.70 ms. Three synthetic scans completed, about 0.050/s. The 12 completed actions had estimated delay beyond due of 143.17/335.44/335.44 ms, from the retained lease inspection time minus 60 s and the due time. A renewal would overstate this estimate. Sparse API polling saw zero lag where measurable. No missed renewal was observed. These short actions do not test long-running provider work. Worker launch to observed maintenance took 988 ms on this run. Search depth 64 allowed independent maintenance and delivery in the interruption suite.

The 100 status queries measured 2.169/3.369/3.860 ms. Pool checkout was 0.029/0.092/0.442 ms. The capped aggregate over the small fixture joined two sequential scans by hash and sorted before LIMIT, with eight buffer hits and zero reads. Revisit the plan with larger history before increasing admission. No matched earlier authenticated status run exists for a regression comparison. The end-of-load combined process RSS was 129.04 MiB, about 1.6% of host RAM. The different workload and end samples cannot determine peak growth. The container ceilings together with these two samples still fit the 70% budget.

Redis reported nine connections at each five-minute sample, including one inspector. Idle memory moved from 2,919,112 to 2,838,160 bytes. At load end it was 2,861,160 bytes. Command deltas 16,293 idle and 1,635 in the DB and mock-load window extrapolate to about 23.46 million or 69.65 million commands over 30 days at constant rates. These include monitoring. No remote tier, paid quota or hosted capacity is assumed. Local provider spend was zero. Check any future service allowance before deployment.

Production builds used npm.cmd run build -w shared, then the backend and frontend build commands with isolated --outDir locations under the ignored dependency cache. Each pair used a new destination and then reused it. Cold output times were 6.834, 7.204 and 7.298 s. Warm output times were 6.879, 6.905 and 6.425 s. OS caches stayed enabled. The web build reported 139.30 kB gzip JavaScript and 2.75 kB gzip CSS. These are build metrics. Browser paint and cold hosted startup were outside this local fixture run.

## SESSION-038 • Installed correction

The isolated upgrade control for PERF-004 history used run_history and returned 50 rows at 663 requests/s. p50/p95/p99 were 1.264/2.432/5.275 ms and pool wait was 0.020/0.047/0.112 ms. API liveness across 90 sequential requests measured 1.89/6.12 ms p50/p95. These short controls do not measure authenticated status or sustained worker capacity.

## SESSION-037 • BLK-018 candidate

The correction rechecks one locked maintenance row by primary key. Synthetic contention tests deliberately held locks for 1.1 s across one-second expiry thresholds. These timings test correctness. The separate pre-worker API smoke measured 90 sequential liveness calls at 1.38/2.96 ms p50/p95. Loop lag measured 16.08/16.21 ms p95/p99 over 1,928 samples, RSS 98,881,536 bytes. No worker throughput or authenticated status measurement is implied. Sustained §33.4 evaluation remains open.

## SESSION-036 • Installed 008, verification blocked

The isolated installed run before the expanded regression measured 90 sequential API liveness requests at 4.00/8.90 ms p50/p95, loop lag 16.29/18.10 ms p95/p99, RSS 99,532,800 bytes. The populated eight-client PH-02 history control measured 11.07/43.58/63.99 ms at 365 requests/s. Prior SESSION-035 history was 10.97/26.19/43.96 ms at 377 requests/s. Recheck the higher latency with repeated comparable runs and pool wait measurements. These are short controls. Worker, authenticated status and sustained capacity evidence remain pending. The 1.1 s quota lock in TEST-095 deliberately exceeds a one-second fixture deadline.

## SESSION-035 • Isolated candidate sample

At 64 delayed search jobs, new search work remained pending while maintenance and an inert delivery completed. The child exited within the 20 s shutdown bound. During the separate API smoke before queue startup, 90 sequential liveness calls measured 2.14/5.93 ms p50/p95. API loop p95/p99 measured 16.11/16.37 ms over 1,923 samples and RSS was 98,287,616 bytes. This run does not measure worker latency or authenticated polling. The populated upgrade included the existing PH-02 plans. Queue-specific plans, production build comparisons, sustained idle and five-client measurements remain open.

## PH-03 planning sample • SESSION-033

PH-02 baseline only, b07841f on Windows, Node 26.15.1, pg 8.23.1, Docker 29.6.2, disposable PostgreSQL 18 and Redis 8. The isolated legacy upgrade with --plans passed. Among the six repository samples, eight-client candidates had the highest p95. Its total p50/p95/p99 was 7.044/13.424/19.028 ms, checkout 0.086/8.102/11.513 ms and 812 operations/s. Single-client candidates measured 2.987/4.060/4.619 ms and 318 operations/s. These are repeated baseline observations, with no candidate code change. Short samples cannot establish tail guarantees.

Proposed PERF-002 and PERF-003 checks measure lag beyond due time, 30 s recovery, 10 s renewal against 60 s leases, API and worker loop delay, DB pool wait, idle command rate, sockets and combined RSS under five polling clients and saturated fixture search. Keep maintenance isolated. Worker benchmarks, outage timing and shutdown limits remain untested.

## MOD-02.02 • PERF-004

Measure repository calls including pool checkout. Separate acquisition, lock round trips, statement and batch latencies. Pool max four, checkout and server statement limits 2 s, client guard 2.2 s. Bound URL batches to 500, history to 50 and attempts to the configured limits. Indexed lookups target O(log n + page size). Sorting n submitted URLs takes O(n log n) and O(n) space. Compare the same seeded scale as SESSION-028, three groups of 30, warm and contended. Record plans, buffers, bytes and throughput separately from CI assertions. Local hot read p95 target 100 ms.

SESSION-031 • Candidate 007 on disposable PostgreSQL 18, local Windows, Node 26.15.1. Each row covers 90 transactions in three groups of 30 with a four-connection pool. End-to-end time includes checkout, BEGIN, time limits, read and COMMIT. The eight-reader sample queues above pool capacity. The candidate list is a routing input, with spending still gated by reserve and authorizeDispatch.

| Repository | Readers | Total p50/p95/p99 ms | Checkout p95 ms | Statement p95 ms | Operations/s |
|---|---:|---|---:|---:|---:|
| History | 1 | 3.001/3.572/6.492 | 0.028 | 1.539 | 319 |
| Registry | 1 | 3.066/4.734/9.204 | 0.027 | 1.946 | 300 |
| Candidates | 1 | 2.882/3.926/4.576 | 0.029 | 2.133 | 328 |
| History | 8 | 4.980/12.998/20.006 | 4.963 | 2.083 | 848 |
| Registry | 8 | 7.114/11.670/14.517 | 5.992 | 3.020 | 820 |
| Candidates | 8 | 8.056/13.870/19.675 | 8.033 | 3.960 | 576 |

The prior Module 2.1 history p95 of 2.524 ms measured one query. In this run raw history was 1.349 ms, pool and transaction overhead included only in the table. Two candidate runs had maximum contended p95 of 17.999 and 13.870 ms. Both stayed below 100 ms. No production, sustained load or external-provider claim.

Growth writes took 42,512 ms for 10,000 runs, 100,000 synthetic URLs and 500,000 memberships. Combined URL and membership relations used 124,575,744 bytes including indexes of 24,109,056 and 40,722,432 bytes. Added 1,000 each of windows, checkpoints, connections and modes in 291 ms. EXPLAIN (ANALYZE, BUFFERS) on the inner predicates found one row via repository_window and one via the unique batch index, three shared hits each. Candidate join selected 24 rows using live_sources with 25 shared hits. All estimates matched, zero disk reads on these warm plans. The 500-URL rollback test took 165 ms. The deliberately blocked admission took 530 ms through lease expiry and left no writes.

SESSION-032 • Two installed 007 runs using the same scale, group sizes and pool. Each cell below gives the first and repeat samples. Times include pool acquisition.

| Path | Readers | Total p50/p95/p99 ms | Checkout p95 ms | Statement p95 ms | Operations/s |
|---|---:|---|---:|---:|---:|
| history | 1 | 6.893/9.721/15.503 and 8.348/13.678/103.28 | 0.078 and 0.082 | 4.247 and 6.194 | 136 and 97 |
| registry | 1 | 6.888/10.282/13.01 and 9.344/19.168/38.522 | 0.065 and 0.095 | 5.211 and 8.388 | 139 and 90 |
| candidates | 1 | 8.091/14.865/16.992 and 8.805/14.333/26.135 | 0.078 and 0.092 | 5.415 and 6.441 | 117 and 103 |
| history | 8 | 14.616/48.473/69.564 and 14.492/33.552/53.744 | 20.496 and 14.904 | 12.619 and 7.933 | 330 and 348 |
| registry | 8 | 14.898/35.494/46.999 and 12.471/26.714/35.261 | 16.536 and 12.187 | 8.16 and 7.273 | 333 and 361 |
| candidates | 8 | 17.088/33.495/49.943 and 13.717/25.558/42.015 | 21.173 and 13.567 | 15.108 and 6.92 | 292 and 334 |

All p95 values met the 100 ms local target. The repeat had a 103.28 ms single-reader history p99. The slowdown from SESSION-031 exceeds the 15% investigation threshold. Raw history p95 also rose to 4.428 and 4.639 ms, with four buffer hits and no reads. Growth writes took 85,194 and 83,856 ms. URL and membership storage including indexes was 125,108,224 and 124,698,624 bytes. Both runs retained indexed window and stream lookups, 24 candidate rows and zero physical reads on those three plans. The 500-URL rollback took 290 and 276 ms. Blocked admission waited 546 ms in each run. Neither the migration digest nor these access paths changed. The cause of the slower timings remains unconfirmed. Repeat on a controlled host before deployment and compare checkout, statement and host load separately.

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
