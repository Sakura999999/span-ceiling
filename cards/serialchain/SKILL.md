# Every stage waits (serialchain)

Question: How many milliseconds does the whole batch save when rank falls from 80 to 20 ms?

parse, rank, fetch and send run in sequence. Fetch needs the ranked keys. There is no other work to hide a faster ranking step.

Model: a synthetic batch with unlimited workers, zero scheduling cost and fixed dependencies. Every predecessor must finish before a stage starts. All terminal stages are required. Durations are integers in milliseconds. Only rank changes. This is a counterfactual estimate, never a production measurement.

The batch falls from 160 to 100 ms. A zero-cost rank would still leave 80 ms of work. Check whether the caller actually uses rank output to issue fetch. An apparent waterfall without dependency information cannot establish that.

Decision: report 60 ms saved under these assumptions. Do not transfer this answer to another dependency graph. If the edges are unknown, ask for the dependency trace.

The input and the six expected metrics below travel together. The knee is the largest replacement duration up to the original duration that still attains the floor.

```json
{"id":"serialchain","input":{"target":"rank","reducedMs":20,"stages":[{"id":"parse","ms":10,"after":[]},{"id":"rank","ms":80,"after":["parse"]},{"id":"fetch","ms":65,"after":["rank"]},{"id":"send","ms":5,"after":["fetch"]}]},"expected":{"beforeMs":160,"afterMs":100,"floorMs":80,"savedMs":60,"maxSavingMs":80,"kneeMs":0}}
```
