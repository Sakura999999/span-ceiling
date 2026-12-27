# Span Ceiling

A ranking stage fell from **80 ms to 20 ms**. How much sooner did the batch finish?

Three batches give three different answers. The four stage durations are identical across the examples. Only the dependencies change. This is an offline lab for performance reviews and a portable Knolo pack for agents that answer timing questions.

| Which outputs have to finish? | Before | After | Saved | Best possible by speeding up rank alone |
| --- | ---: | ---: | ---: | ---: |
| [Each stage waits for the last](cards/serialchain/SKILL.md) | 160 | 100 | **60** | 80 ms saved |
| [Two branches join before send](cards/forkjoin/SKILL.md) | 95 | 80 | **15** | 15 ms saved |
| [Two required outputs tie](cards/tiedfinish/SKILL.md) | 80 | 80 | **0** | 0 ms saved |

All times are synthetic, in milliseconds. If all you know is that ranking got four times as fast, **ask for the dependency graph and the completion condition**.

## Try it

Download [lab.html](lab.html) and open it locally. No installation, server or network access is needed. Select **Fork / join**, press **Jump to knee**, then move the slider down. At 65 ms the fetch branch takes over. Making rank even faster leaves the whole batch at 80 ms.

[![Offline lab showing the branch switch and a 15 ms saving](preview.png)](lab.html)

With Node.js 22.24.0 you can also run these commands directly in a checkout.

```sh
node lab.mjs
node lab.mjs 65
node --test test.mjs evidence.test.mjs
```

## Replay the evidence

Use Node.js 22 and npm. The first command downloads the locked public dependencies. Verification works offline after installation.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run verify
```

The verifier builds the image from the three [cards](cards) in a temporary publisher home and requires byte-for-byte agreement with the submitted [V5 image](proof/skills.v5). An isolated reader mounts it by pin, starts the MCP server over stdio, and calls `knolo_verify`, `knolo_search` and `knolo_get`. The reader checks each returned card against its source and recomputes six metrics from the JSON **inside the retrieved object**.

For each question it also exports a fresh caller-redacted receipt, verifies and cites both the fresh and the archived bundles, compares the archived output with the committed check file, and binds the query, plan, result, state and object to the current hit. Fresh receipt IDs and timestamps can change. No login, private scopes, registry publication, model or external data are needed.

| Query | Archived receipt | Actual verify and cite output |
| --- | --- | --- |
| `serialchain` | [bundle](proof/serialchain.receipt.json) | [output](proof/serialchain.check.json) |
| `forkjoin` | [bundle](proof/forkjoin.receipt.json) | [output](proof/forkjoin.check.json) |
| `tiedfinish` | [bundle](proof/tiedfinish.receipt.json) | [output](proof/tiedfinish.check.json) |

[Pin](proof/pin.json) for the shared image

```text
byteSha256  cde293f948e64c31ada926dcfa23f063873bc4125a49abfac71bc612eafb8dce
stateRoot   sha256-52a974c4dc52aefa409958b161f1f6418315c24afaff5173ceb50388737762ab
```

To check a single submitted receipt independently, run the published CLI from the locked installation.

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/forkjoin.receipt.json --pack proof/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/forkjoin.receipt.json --pack proof/skills.v5
```

### Why pair the receipt with a calculation?

All three receipts verify against the **same image**. A valid receipt for the serial batch would be misleading beside a 15 ms claim about the fork. The replay rejects all six wrong pairings. A separate test changes a dependency while preserving the numerical claim and catches the mismatch. An exhaustive path oracle checks every target and integer reduction in 64 forward-edge patterns on four nodes with varying durations.

A Knolo query receipt checks replay integrity. It cannot establish whether the supplied graph describes a live system. The official examples use 20 ms for the new rank time. Other slider settings and custom inputs are local simulations outside those receipts.

## Apply the model to your own batch

Save a JSON object like this as `batch.json`, then run `node lab.mjs --input batch.json`. Use a flat list of unique stages. Edges go from every name in `after` to that stage. Order in the file is immaterial.

```json
{
  "target": "rank",
  "reducedMs": 20,
  "stages": [
    {"id":"parse","ms":10,"after":[]},
    {"id":"rank","ms":80,"after":["parse"]},
    {"id":"fetch","ms":65,"after":["parse"]},
    {"id":"send","ms":5,"after":["rank","fetch"]}
  ]
}
```

`reducedMs` is the replacement duration. `floorMs` is completion time if the target costs zero. `kneeMs` is the largest target duration, up to its original duration, that still reaches that floor. The returned paths are representative longest paths, with ties resolved by lexicographic stage ID sequence. Each row contains start and end times before and after.

For each path through the target, substituting duration *x* adds exactly *x* to its zero-cost length. All other path lengths remain fixed. The longer of these two groups determines completion. [model.mjs](model.mjs) obtains the longest prefix and suffix with forward and reverse passes in linear time, without enumerating paths.

The model requires a DAG, unlimited workers, fixed durations, zero scheduling overhead and all terminal stages. Do not use inclusive nested spans as additive work. Queue delays, retries, partial completion, resource contention and moving network conditions need separate evidence. Values must be integer milliseconds in 0…1,000,000,000. Limits are 4,096 stages and 32,768 edges. Supply JSON with unique field names. As usual, `JSON.parse` cannot report keys already overwritten during decoding.

## Reuse

Run `node lab.mjs --html` after changing the model or cards. To produce new evidence, use `node replay.mjs --build` in a separate working copy with no `proof/` directory. It refuses to replace existing evidence. Keep the reviewed inputs and outputs together.

Original synthetic examples, implementation and tests created with OpenAI Codex for [Knolo challenge #294, Lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294). Licensed under [Apache-2.0](LICENSE). The workflow follows the upstream [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [portable receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) guides. No user traces or customer data are included.
