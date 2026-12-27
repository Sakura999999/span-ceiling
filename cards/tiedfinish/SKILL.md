# Two required outputs tie (tiedfinish)

Question: How many milliseconds does the whole batch save when rank falls from 80 to 20 ms?

An independent rank output and a parse, fetch, send chain both have to finish. There is no edge between them. Cancellation at the first output is outside this model.

Model: a synthetic batch with unlimited workers, zero scheduling cost and fixed dependencies. Every predecessor must finish before a stage starts. All terminal stages are required. Durations are integers in milliseconds. Only rank changes. This is a counterfactual estimate, never a production measurement.

Both paths initially cost 80 ms. Making rank instantaneous cannot move the batch below 80 ms. One reported critical path is an example, not a complete list of ties. Ask which outputs actually block completion before recommending work on one branch.

Decision: report 0 ms saved under these assumptions. Do not transfer this answer to another dependency graph. If the edges are unknown, ask for the dependency trace.

The input and the six expected metrics below travel together. The knee is the largest replacement duration up to the original duration that still attains the floor.

```json
{"id":"tiedfinish","input":{"target":"rank","reducedMs":20,"stages":[{"id":"parse","ms":10,"after":[]},{"id":"rank","ms":80,"after":[]},{"id":"fetch","ms":65,"after":["parse"]},{"id":"send","ms":5,"after":["fetch"]}]},"expected":{"beforeMs":80,"afterMs":80,"floorMs":80,"savedMs":0,"maxSavingMs":0,"kneeMs":80}}
```
