# The join moves (forkjoin)

Question: How many milliseconds does the whole batch save when rank falls from 80 to 20 ms?

After parse, rank and fetch can start together. Send waits for both. The slower branch determines the join time.

Model: a synthetic batch with unlimited workers, zero scheduling cost and fixed dependencies. Every predecessor must finish before a stage starts. All terminal stages are required. Durations are integers in milliseconds. Only rank changes. This is a counterfactual estimate, never a production measurement.

The batch falls from 95 to 80 ms. The critical branch switches from rank to fetch. Rank at 65 ms already attains the 80 ms floor. Further work on rank alone buys no more batch time. Inspect fetch or the stages shared by both branches next.

Decision: report 15 ms saved under these assumptions. Do not transfer this answer to another dependency graph. If the edges are unknown, ask for the dependency trace.

The input and the six expected metrics below travel together. The knee is the largest replacement duration up to the original duration that still attains the floor.

```json
{"id":"forkjoin","input":{"target":"rank","reducedMs":20,"stages":[{"id":"parse","ms":10,"after":[]},{"id":"rank","ms":80,"after":["parse"]},{"id":"fetch","ms":65,"after":["parse"]},{"id":"send","ms":5,"after":["rank","fetch"]}]},"expected":{"beforeMs":95,"afterMs":80,"floorMs":80,"savedMs":15,"maxSavingMs":15,"kneeMs":65}}
```
