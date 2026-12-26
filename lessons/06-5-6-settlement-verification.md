# Checking an exact settlement end to end

Use separate checks for minimum count, evidence and user-visible behavior. A balanced result can have too many payments. A minimum result can still have misleading explanations.

1. Compare small cases with exhaustive search and verify every member's incoming minus outgoing total.
2. Replay evidence against each event obligation and each suggested payment. Include disconnected groups where the optimum requires exchanges.
3. Measure 20 nonzero balances in Release mode. Separate computation from database and serialization costs. Include simultaneous requests, since each active calculation needs its own working memory.
4. Use two browser sessions to check current and saved evidence. Change the saved result in one session while reviewing it in the other.

In .NET, Stopwatch measures elapsed time. Allocation counters measure bytes allocated and cannot establish peak resident memory by themselves. Go benchmarks report allocations with benchmem. JavaScript performance.now and Python time.perf_counter provide elapsed timings. For all four, record the dataset and distinguish first-run costs from warm runs.

## Local Core measurements

Release build on Windows with .NET 11.0.1 runtime roll-forward, 20 nonzero members per case. Each case started in a fresh process. Warm time is the median of seven runs. Four-way time measures elapsed time for four calculations started together. Memory columns use decimal MB. Process peaks include runtime overhead. These local measurements exclude HTTP and PostgreSQL.

| Balances | Cold ms | Warm ms | Warm allocation MB | Serial peak MB | Evidence and obligations JSON bytes | Four-way ms | Four-way peak MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Repeated | 187.8 | 31.2 | 10.58 | 69.35 | 2,318 | 50.4 | 88.65 |
| Distinct | 151.3 | 30.3 | 10.58 | 69.05 | 2,300 | 100.8 | 78.16 |
| Single block | 354.3 | 35.9 | 10.68 | 69.53 | 4,424 | 82.6 | 87.11 |
| 3,800 event fragments | 532.4 | 136.2 | 24.78 | 101.32 | 927,202 | 245.2 | 118.95 |

For repeated balances, use ten people on each side at $50. For distinct balances use $1 through $10 on each side. For one indivisible block, creditors have $10 through $100 in steps of $10. Debtors owe $11 through $91 in steps of $10 plus one more $91. Every proper nonempty subset of debtors has a total that cannot be divided evenly by ten.

Construct one exact USD event per largest-first match. For the last row, double the single-block amounts and split each of the 19 matches into 200 identical cent-accurate events. The number of members bounds the optimizer's table size. The number of original event obligations still affects evidence size and runtime.

## API measurements

The API allows four simultaneous Simplified calculations per process for groups with 17–20 members. Waiting requests can cancel. Direct and smaller groups bypass this limit. Each large calculation allocated about 10.6–11.8 MB in these API fixtures.

One local Release run used ASP.NET TestServer and PostgreSQL in Docker. All groups had 20 nonzero balances. The fragment fixture here uses 240 events. Times below are warm samples in milliseconds. Lock time runs from the group row lock query returning to transaction commit. Six reads means total wall time for a concurrent batch of previews and member explanations.

| Fixture | Preview | Member explanation | Finalise | Lock held | Six reads | Snapshot bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Repeated | 71.8 | 67.7 | 110.9 | 99.4 | 270.4 | 10,686 |
| Distinct | 107.5 | 78.3 | 111.8 | 97.1 | 127.0 | 10,668 |
| Single block | 65.5 | 68.3 | 111.8 | 101.7 | 119.0 | 18,770 |
| 240 fragments | 83.7 | 78.3 | 387.9 | 361.2 | 166.5 | 165,776 |

The first preview in the process took 884.4 ms. A concurrent preview, explanation and finalisation on the fragmented fixture finished in 409.2 ms with the group lock held for 356.3 ms. Peak test-host working set was 354,541,568 bytes including the runtime and harness. Recheck long event histories when evaluating deployment capacity, since a membership limit leaves event count unbounded.

## Reproduce the browser scenario

From frontend with Docker and a compatible browser available, run `pnpm test:browser membership.spec.ts -g "optimal settlement" --workers=1 --retries=0`. The harness builds the application and creates a disposable PostgreSQL database. Use separate Playwright contexts so the creator and member have independent cookies.
