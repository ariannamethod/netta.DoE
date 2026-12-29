# netta.DoE · Model card

**One file holds the dialogue and the experts who decide how it speaks.**

The first two checkpoints pair the English dialogue of [Leo](https://github.com/ariannamethod/leo2) with four learned experts. The island of passages available to them changes with the question. A reader can connect a second source, follow a topic for several turns, then disconnect that source without retraining or rewriting the model.

[Run the model](README.md#speak) · [AMWF v1](FORMAT.md) · [Training code](train.py) · [Runtime history](NETTADOELOG.md)

## What is in the weights?

Each of the first two Leo snapshots occupies **588,095 bytes**. Of these, 7,312 bytes are trainable FP32 parameters. The largest section holds the words of the dialogue. Both forms of memory travel in the same file.

| Section | Bytes | Contents |
| --- | ---: | --- |
| VOTE | 7,504 | 1,828 learned parameters and 48 normalization values |
| MERG | 3,072 | 768 merges on top of 256 byte IDs |
| ENDS | 22,024 | 5,506 turn boundaries in alternating human and Leo order |
| WORD | 29,734 | Question terms and offsets into the postings |
| PAIR | 15,664 | Pair IDs for the term index |
| TAPE | 509,967 | 407,973 ten-bit token IDs |
| Header, directory and alignment | 130 | Shapes, sizes, offsets and checksums |

The two releases share the same vocabulary, roles, index and tape. Only VOTE and its associated checksums change. The layout is fixed by AMWF v1. The [loader](amwf.js) validates the section directory and CRCs before it reads the dialogue.

## How an answer takes shape

1. The runtime looks up the question and builds an island with up to twelve internal pairs and eight external records. It keeps who said what in a bounded working history. A follow-up can carry the previous topic. The default window holds 24 successful exchanges.
2. Candidate answers include whole turns, external records and combinations of a local opening with source text. The BPE walk can move between passages when their recent token context agrees. It records both source positions and the words of the bridge.
3. Each candidate becomes a vector of 24 features measuring question overlap, continuity between sentences, repeated phrases, endings and other properties of the whole turn. Means and standard deviations come from the original training split.
4. All four experts read the vector. Each produces a proposal and a vote. The runtime blends their joint score with lexical coverage, anchoring and source relevance. The trace exposes where the answer came from.

The external interface accepts records from a caller. The included [field notebook](Fieldnotes.txt) is fiction. The reader can use another model or a database through the same [provider interface](demo-provider.js). The current runtime keeps working history in memory. Dialogue leaves the trained parameters frozen. An explicit [memory write](README.md#remember-one-observation) adds a selected observation to the dialogue of a new file. A [refit](refit.py) updates the learned parameters and preserves the dialogue.

### Four votes

For normalized features `x`, each expert has a 24 × 16 projection, a bias, a proposal vector, a memory vote vector, a direct input vote vector and a vote bias. Each has 457 trainable scalars. Four of them make 1,828. The election draws on [Janus MicroParliament](https://github.com/ariannamethod/janus.oracle/blob/main/experts/micro_parliament.py).

```text
h[e]        = tanh(x @ W[e] + b[e])
proposal[e] = h[e] · v[e]
vote[e]     = h[e] · r[e] + x · g[e] + c[e]
gate        = softmax(vote)
score       = sum(gate[e] * proposal[e] for e in 0..3)
```

For English candidates the neural contribution to the final rank is `0.85 * tanh(score / 4)`. [engine.js](engine.js) defines the remaining terms and eligibility rules. Exact word matches matter, so a paraphrase can miss the relevant passage. A legal BPE transition can still change meaning. Inspect the two fragments in the trace when reading a new combination.

## Training

Input is [leo_train.jsonl](https://github.com/ariannamethod/leo2/blob/main/leo_train.jsonl), SHA-256 `f7f9450676ac327837491a384b7affe14beff07b2a4c63f8295e91b2dc8e2deb`. The trainer checks the input hash, reads role pairs, learns the byte merges, and verifies the token round trip. The vocabulary and index cover the full dialogue. The ranking split groups normalized questions. A group enters evaluation when the first eight hex digits of its SHA-256, interpreted as an integer, have remainder zero modulo five.

The objective is mean cross entropy over each group of candidate scores. The intact turn is the training target. Candidate position is absent from the 24 features. Both original releases use Adam with moments 0.9 and 0.999, epsilon 1e-7 and fresh optimizer state at the beginning of each stage.

| Stage | Data | Initialization | Epochs | Batch cap | Learning rate |
| --- | --- | --- | ---: | ---: | ---: |
| 0001 | 2,182 five-way groups with an unrelated answer, splice, loop and cut | Seed 7, same random stream for initialization and shuffling | 14 | 96 | 0.007 |
| 0002 | Original groups plus 1,565 four-way groups with a related answer, intact prefix and added ending | 0001 parameters, seed 17 for shuffling | 14 | 80 | 0.002 |

The native path uses NoTorch for the projections, tanh, election and vector-Jacobian products. [native/experts.c](native/experts.c) implements the grouped objective and the chain rule for the proposal and vote. Python constructs the groups. All four seats participate. The default trainer now calls NoTorch for initialization and Adam. The original releases below retain their historical NumPy schedule.

### Native training and short refits

The main path uses `from notorch import Notorch` from the pinned submodule. The binding loads a shared library built from NoTorch and the AMWF operations. Six FP32 tensors live on one NoTorch CPU tape per stage. Initialization uses `nt_rng_normal_values` with seed 7. Python's standard library samples controls and shuffles examples, with separate seeds 7 and 17 for the two stages. `nt_tape_adam_step` uses epsilon 1e-8. A new fit recomputes the vocabulary, postings, feature statistics and experts for each corpus.

The optional refit opens a fresh tape and a learned Chuck Loss Architect instance. It samples training answers with at least 14 words. HOLD, BRAKE and PUSH are enabled. Feedback follows the update on the same five-way batch. The report also scores up to 256 held-out groups before and after the run. Only VOTE parameters and checksums change in the resulting file.

## Measured behavior

A strict win requires the intact reply to score higher. Ties lose. The ranking evaluation presents held-out question groups to the experts. The separate reader replay queries the full indexed dialogue.

| Expert ranking | 0001 | 0002 |
| --- | ---: | ---: |
| Above a related answer | 285 / 350 | 291 / 350 |
| Above a sentence-boundary prefix | 282 / 350 | 305 / 350 |
| Above the answer with an added ending | 248 / 350 | 246 / 350 |
| Above all three | 189 / 350 | 203 / 350 |
| Above all four original controls | 464 / 569 | 457 / 569 |

The second stage gained 23 wins against prefixes. It lost two against added endings and seven on the original five-way task. In a fresh replay of the 2,753 corpus questions, the default reader selected complete replies on all 2,753 with each file. Under explicit branch preference, 127 questions per file produced a new combination relative to the active passages. The replay checks the origin of every trigram on those paths.

### Reproduction

The original snapshots were trained with the NumPy reference. [0002.amwf](0002.amwf) is the public checkpoint. The [private archive](https://huggingface.co/ataeff/amwf) keeps both. On Linux x86-64 with Python 3.12.16 and NumPy 2.3.5, `make reference` rebuilt both files byte for byte. The hybrid `make train-numpy` fit from the same initialization produced the same decision on every intact-versus-alternative comparison across the two panels. The maximum absolute parameter differences were 2.97e-5 and 4.40e-5. The exact file hashes below identify the original releases.

| Snapshot | SHA-256 |
| --- | --- |
| 0001.amwf | `651910487b4e108cb05633aa8df9df800bf5db6c626cf72cc5a473aa5e288529` |
| 0002.amwf | `2d79193b65815b43b5616136a62c7018763b9c1afc1dd653ed67d90643cd71ea` |

After training, run `python3 check_fits.py build/<run> build/<reference-run>` with the two printed directories. For a hybrid run it requires parity. For a full native run it scores both models on the fixed historical controls with each model’s own normalization.

| Leo on identical historical controls | Five-way · 569 | Four-way · 350 |
| --- | ---: | ---: |
| Original 0001 | 464 | 189 |
| Native 0001 | 439 | 186 |
| Original 0002 | 457 | 203 |
| Native 0002 | 456 | 196 |

The native trainer’s own five-way controls use another random sampler. Its report gives 452 and 438 wins on those groups. The four-way groups are deterministic. The public file remains the original 0002. See the [engineering log](NETTADOELOG.md) for the replay and browser checks.
