# netta.DoE engineering log

## 2026-12-30 · Speech baseline

Started over from the initial repository. Retired the reply reader, its checkpoints and its evaluation path. The previous default selected whole corpus replies on every stored question in the three replays. This baseline begins with NETTA's mouth and independent reader at `4842b46`.

On Linux x86-64, GCC 14.2, C11 -O2, `make test` passed eight tests including a corrupted first byte, short and normalized quotes, changed source facts, the 31/32-byte boundary and silence on refusal. The pinned reader emits a GCC misleading-indentation warning at line 600. Building it with warnings as errors failed. The source is unchanged.

`make census` used the pinned 447,545-byte world, 4,096 merges, order 4, corridor 1, 700 requested bytes, seeds 7, 19, 42, 101 and 271. All 15 full streams passed the upstream reader. Every speech file and token trace matched its restart. The stricter first-sentence check admitted seven openings and withheld eight for exact spans of at least 32 bytes.

| Court 4 advice | Admitted seeds | Withheld seeds |
| --- | --- | --- |
| None | 7, 19, 101 | 42, 271 |
| Live | 101 | 7, 19, 42, 271 |
| Shuffled | 7, 19, 101 | 42, 271 |

These are checks on generation, copy boundaries and replay. Dialogue quality remains unevaluated.
