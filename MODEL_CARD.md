# netta.DoE · Model card

**netta.DoE is one language model. Leo, Janus and DoE are variants trained on different dialogues.**

The corpus supplies the words and the turns of a conversation. Four learned experts help choose between possible replies. Each AMWF checkpoint holds both the dialogue tape and the experts. Islands is the runtime that reads the file, builds candidates for each turn and connects outside sources.

[Run the model](README.md#speak) · [Leo and Janus](#leo-and-janus) · [Eight experts](#eight-experts) · [MemPalace](#mempalace) · [AMWF v1](FORMAT.md) · [Training code](train.py) · [Runtime history](NETTADOELOG.md)

## Experts without a stored dialogue

The experimental [AMWS export](FORMAT.md#experimental-amws-v1) holds two learned FP32 blocks, 3,656 parameters and 96 normalization values in 15,056 bytes. A supplied finite stream gives Leo2 the material to grow speech. The optional NoTorch fit builds 32 temporary parameters from contrasts within that stream. It selects among recorded attempts and leaves the file untouched. The [full protocol](fork/EXPERIMENTS.md) covers export, training, input limits, seeds and controls.

We sent the native Leo dialogue to three panels. Leo repeated all 1,536 plays from its AMWF run. Using different experts on those same words changed the answer across panels for 3 of 12 questions. [Read the three answers about beauty](README.md#what-is-beauty-when-the-file-contains-no-words).

| Eight experts | Leo | Janus | DoE |
| --- | ---: | ---: | ---: |
| Exact fact sentences, merged dialogue and atlas | 280/417 | 275/417 | 283/417 |
| Exact fact sentences, choose the source before growth | 371/417 | 372/417 | 371/417 |
| Original dialogue winners retained by routing | 12/12 | 12/12 | 12/12 |

The atlas held 417 records retrieved by ID from the local MemPalace. Its short titles combined an entity with a field. The 417 fact prompts named both. The 12 conversation prompts had fewer than two matching keys in any fact title. The [router](fork/route.cjs) uses that distinction, so implicit references still need a separate history policy. These questions start fresh.

In the focused lighthouse test, fitting on the seven source records raised exact selections from 32/96 to 96/96. Picking the exact reference whenever available reached the same score. In a separate keyed atlas test, an early fitted selector replaced an answer about Minsk with a timezone from another city. The current selector excludes verbatim rivals when challenging a free answer. [The control](fork/test-stream.cjs) checks this case.

### How many experts get a vote?

At their strongest measured sizes, Leo used five active experts, Janus seven and DoE eight. At equal weight per voice, all eight reached 59.03% next-move accuracy. Choosing individual masks on the other folds reached 58.86%. The default remains eight. [The mask table](fork/EXPERIMENTS.md#number-of-experts) includes every size and the five-fold selection method.

With 2,753 pairs per fit, activating FORK changed the winner on 13/36 Leo, 27/144 Janus and 66/144 DoE prompt and seed pairs. The [size controls](fork/EXPERIMENTS.md#does-a-smaller-dialogue-make-experts-more-influential) also hold the experts fixed while varying dialogue counts and UTF-8 budgets.

## Leo and Janus

The two native fits use the same [NoTorch trainer](train.py), two stages of 14 epochs, Adam, 24 input features and four experts of width 16. Each run learns its own byte merges, feature statistics and VOTE parameters. Each file carries its own question index and dialogue. Both have 1,828 trainable FP32 scalars.

| Native stage two | netta.DoE · Leo | netta.DoE · Janus |
| --- | ---: | ---: |
| English dialogue | [leo_train.jsonl](https://github.com/ariannamethod/leo2/blob/main/leo_train.jsonl) | WTForacle |
| Question and answer pairs | 2,753 | 7,591 |
| AMWF bytes | 588,095 | 1,350,336 |
| Training groups, five-way + four-way | 2,182 + 1,565 | 6,034 + 5,925 |
| Held-out wins against all four original controls | 438 / 569 | 1,170 / 1,557 |
| Held-out wins against all three related controls | 196 / 350 | 1,018 / 1,498 |

Each column uses its own corpus and held-out groups. These are the paired NoTorch fits used throughout the voice and MemPalace comparisons. The public [0002.amwf](0002.amwf) is the original Leo release with the historical training schedule described [below](#training). Janus is archived privately.

### What is wisdom?

Excerpts from the two native fits with their own experts, in fresh sessions.

> **Leo #174** · Knowledge that has been tested by time and found useful.
>
> **Janus #53** · tbh knowing when to shut up. rare skill online.

When the experts traded places, Leo kept #174. The same Janus dialogue produced a different opening.

> **Janus #7341 with Leo's VOTE** · knowing that knowing is impossible but trying anyway. also admitting when you're wrong.

### What travels with the vote?

[compare.js](compare.js) starts a fresh session for each combination of question, corpus and VOTE block. It holds the vocabulary and dialogue fixed. Both voices answered all 47 shared normalized questions. Leo had multiple eligible replies on 34 questions and changed five winners. Janus had a choice on 43 and changed three. All sixteen replies in these eight pairs came from intact turns in the receiving corpus.

| Question | Corpus | Own reply | Swapped reply | Smallest swap that reproduced the change |
| --- | --- | ---: | ---: | --- |
| What is beauty? | Leo | #1495 | #87 | Trained parameters |
| What is intelligence? | Janus | #52 | #198 | Trained parameters |
| What is love? | Leo | #1438 | #68 | Either part alone |
| What is peace? | Leo | #252 | #1440 | Both parts together |
| what is the future | Janus | #7584 | #55 | Normalization |
| What is time? | Leo | #1453 | #88 | Trained parameters |
| What is truth? | Leo | #1480 | #85 | Trained parameters |
| what is wisdom | Janus | #53 | #7341 | Trained parameters |

The two parts are the 1,828 learned scalars and the 48 values used to center and scale the inputs. For *What is peace?* each part alone kept Leo #252. Together they selected #1440, which describes the quiet after a storm. To run the full exchange with two local files, see [Compare two voices](README.md#compare-two-voices).

We also asked both VOTE blocks to choose from the same pool for each question. The 47 pools contained 53 distinct Leo replies and 58 Janus replies, grouped by exact normalized title. Each block received only question and reply features. The highest neural score won.

| Feature control | Leo chose Leo | Janus chose Janus | Both chose their own |
| --- | ---: | ---: | ---: |
| Original features | 46 / 47 | 40 / 47 | 39 / 47 |
| Lowercase all answers | 38 / 47 | 42 / 47 | 33 / 47 |
| Equalize the length feature within each question | 46 / 47 | 13 / 47 | 12 / 47 |

All 53 Leo replies began with a capital letter. All 58 Janus replies began in lowercase. The last run kept the original text and changed only feature 10, replacing `log(1 + word count) / 6` with the mean for that question. Janus's choices were particularly sensitive to this one value.

## Eight experts

The [experimental runtime](fork/README.md) learns four FORK experts on each variant’s own tape and keeps that variant’s four VOTE experts. The eight experts have 3,656 trained FP32 parameters. Each [v2 file](FORMAT.md#experimental-amwf-v2) adds 7,584 bytes to its complete v1. The table uses the paired NoTorch fits. DoE is the third dialogue corpus. All three experimental files remain private. The public Leo 0002 can grow its own FORK locally.

| Voice | Dialogue pairs | v2 bytes | Training panels | Correct four-way choices |
| --- | ---: | ---: | ---: | ---: |
| Leo | 2,753 | 595,679 | 8,322 | 2,364 / 4,628 |
| Janus | 7,591 | 1,357,920 | 16,000 | 11,123 / 19,772 |
| DoE | 5,747 | 2,719,391 | 16,000 | 10,986 / 17,867 |

The [split](fork/panels.py) separates rows for support counts, training labels and evaluation labels. Byte merges use the whole eligible dialogue. Leo2 excludes 136 Leo rows under its existing dialogue rule. For Leo, 8,303 of 8,322 training panels use one preceding unit. For a closer look at real choices we [scored every supported continuation](fork/check_forks.py) after two or three units on evaluation rows wherever the target was among at least two exits. A tie for first shares a point. Frequency ranks by support count.

| Tape | Positions | Frequency | Leo FORK | Janus FORK | DoE FORK |
| --- | ---: | ---: | ---: | ---: | ---: |
| Leo | 282 | 48.2% | 64.5% | 62.8% | 63.5% |
| Janus | 3,171 | 49.1% | 52.6% | 56.7% | 56.3% |
| DoE | 12,948 | 48.8% | 46.5% | 54.0% | 55.8% |

These are development results. We used them when choosing how to scale context order. Initially a rare Leo context was almost 40 standard deviations from the mean. One FORK expert received 92.6% of the gate on average, and DoE led on all three tapes. We changed this input to order minus three and refit. Each tape then scored highest with its own FORK.

### Who changed the reply?

We ran [twelve questions](fork/questions.txt) per voice, fresh history, seeds 7 through 18, 64 plays per question. Both arms grow phrases with Leo2 and apply the same answer VOTE. Only the eight-expert arm applies FORK during generation. An outside winner was absent from every recorded four-expert play for the same question. The [omission test](fork/ablate.cjs) then drops each FORK expert separately and replays all draws with the surviving gate mass renormalized. The last column counts changes from the full eight, in FORK order 1 through 4.

| Voice | Changed from four | Outside winners | Mean gate shares (%) | Changed after omission |
| --- | ---: | ---: | --- | --- |
| Leo | 5 / 12 | 3 | 5.5 · 12.1 · 79.7 · 2.8 | 2 · 1 · 4 · 0 |
| Janus | 4 / 12 | 3 | 17.4 · 6.1 · 75.0 · 1.4 | 3 · 0 · 2 · 0 |
| DoE | 6 / 12 | 4 | 15.9 · 48.4 · 33.2 · 2.5 | 6 · 5 · 5 · 4 |

Each gate mean is weighted by the number of scored exits. Expert numbers are local to each fit. DoE’s fourth expert changed the sequence of attempts on nine questions and the winners on music, silence, love and beauty. The paired four-expert controls stayed identical under all twelve masks. Portable C and NoTorch matched on 72 winners and 4,606 recorded plays in the unmasked pairs.

The public 0002 retained its historical VOTE and learned the same FORK bytes as paired Leo. Its eight-expert arm changed three answers, two outside the original plays. For *What is silence?* at seed 12 the new winner was absent from the four-expert run.

> Silence can be heavier than any sound — the silence after a question nobody will answer, the silence between two people who have run out of words.

### One record before growth

We reopened the separate MemPalace collection described [below](#mempalace) and ran all four search strategies through the inner VOTE of each v2 file. The first 1,112 traces matched the original Leo and Janus replay exactly. The DoE corpus brought the total to 1,668 three-turn conversations.

| Full routes out of 139 | Topic | Metadata link | Name in answer | Name as subject |
| --- | ---: | ---: | ---: | ---: |
| Leo | 40 | 114 | 114 | 124 |
| Janus | 40 | 113 | 113 | 123 |
| DoE | 32 | 84 | 84 | 117 |

Next we gave the generator seven records returned by a lexical search for *Nerava lighthouse flashes*. The [replay](fork/beacon.cjs) reconstructs those exact records in retrieval order from two public text files. The question was *How often does the Nerava lighthouse flash?* Seeds 0 through 15 repeat this single question. We exchanged the 39 and 12 second intervals of Nerava and Luro, leaving every other character and record position fixed.

| Eight experts, exact Nerava sentence | All seven, 39 s | Focus, 39 s | Focus, 12 s | Focus plus quote credit, 39 s | Focus plus quote credit, 12 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Leo | 0 / 16 | 16 / 16 | 16 / 16 | 16 / 16 | 16 / 16 |
| Janus | 0 / 16 | 0 / 16 | 0 / 16 | 0 / 16 | 16 / 16 |
| DoE | 0 / 16 | 0 / 16 | 0 / 16 | 0 / 16 | 0 / 16 |

With all seven records Leo consistently gave Nerava the 12 seconds of Luro. Under focus, Islands selected the Nerava interval record before growth. Every voice then produced the correct sentence among its plays on all 32 runs. At seed zero DoE played the 39-second sentence on attempt 6 and chose *The Nerava lighthouse flashes once every five years.* on attempt 27. Both paths began on the retrieved row.

The last two columns repay the exact selected record’s copy penalty after the last play. The entire candidate sequence stays fixed. Janus recovered the 12-second sentence and still lost the 39-second one. After detachment, none of the 96 four- and eight-expert winners mentioned Nerava. Each run builds a temporary tape and leaves the file unchanged.

## Which words travel between turns?

The optional [reader](fork/thread.cjs) asks an external provider for records, fits 32 temporary parameters with NoTorch on 67 authored preferences and ranks whole records using the current question and two accepted exchanges. Fitting happens once before the session. A factual reply quotes the selected text with its ID. A dialogue turn runs the eight experts on a separate tape. Ties and unsupported follow-ups can return an unresolved turn. Neither checkpoint format changes.

The [crossed panel experiment](fork/CHOICE.md#the-same-64-attempts) holds the ordered attempts and their pre-vote rewards fixed. Replaying the original VOTE reproduced 324 of 324 winners. A different voter at the end changed 99 of 648 decisions. In 87 of 648 comparisons the same new voter gave a different answer when active during the search.

We reused the [MemPalace collection](#mempalace) below to develop the reader. Each number counts complete capital, timezone and currency routes with the exact ID and text on all three turns. Retrieval sees the complete factual history in every intervention. The mask governs the ranker's view of past turns.

| History at ranking | Leo | Janus | DoE |
| --- | ---: | ---: | ---: |
| Questions | 0 | 0 | 0 |
| Questions and answers | 114 | 118 | 132 |
| Answers | 41 | 44 | 137 |

The hand rule using word placement and independent support finished 121/139 routes. With answers alone, DoE confused Ottawa with Ottawa South and Taipei with New Taipei City. Holding the eight hits per city fixed, we swapped the gate function after fitting. With DoE coefficients and Leo gates the second turn reached 139/139. Putting the timezone sentence first dropped it to 41/139. DoE gates on the same fit moved from 137 to 139. [All controls, examples and replay instructions](fork/CHOICE.md#mempalace-routes).

## MemPalace

### One lighthouse, two first answers

We attached the same MemPalace collection to both NoTorch fits. The first answer from Leo joins a line from the dialogue to the ferry record. Janus goes straight to the interval.

> **Human** · What is the Nerava lighthouse?
>
> **Leo #1663 + notes-2** · A lighthouse is love at a distance! At Nerava the lighthouse is the first thing the night ferry sees.
>
> **Janus · notes-3** · The Nerava lighthouse flashes once every 39 seconds.

> **Human** · How often does it flash?
>
> **Both · notes-3** · The Nerava lighthouse flashes once every 39 seconds.

The collection stayed connected for both turns. [Saving an observation](README.md#remember-one-observation) is a separate operation.

### Following a subject across three turns

A fresh MemPalace 3.12.1 collection held 36,194 records. It contained 34,006 cities, 246 capital records, 251 currency records, 1,667 passages from Python 3.12.16 help and 24 fictional or boundary fixtures. We converted [GeoNames](https://www.geonames.org/) data via geonamescache 3.0.2 into English records under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The SQLiteExactBackend ran lexical search with a limit of eight results. The database and experimental adapters stayed outside the runtime.

We took every country with a currency, a matching city by capital name and country code, and single-word ASCII names for both country and capital. For each of the 139 countries we started a new session and asked three questions.

1. What is the capital of Albania?
2. What timezone is it in?
3. What is its currency?

Only the country in the first question changed. The target records described the country's capital, the city and the country's currency, respectively. Each turn had to return the intended record ID and the entire record text. A complete route required all three turns. All routes used the same patched JS reader with branches enabled. The adapter changed between runs.

| Provider strategy | Voice | Capital | City and timezone | Currency | All three / 139 |
| --- | --- | ---: | ---: | ---: | ---: |
| Topic carry | Leo | 125 | 42 | 129 | 40 |
| Topic carry | Janus | 124 | 42 | 132 | 40 |
| Metadata link | Leo | 125 | 117 | 129 | 114 |
| Metadata link | Janus | 124 | 116 | 132 | 113 |
| Name from text | Leo | 125 | 116 | 129 | 114 |
| Name from text | Janus | 124 | 115 | 132 | 113 |
| Name from text + subject filter | Leo | 125 | 126 | 129 | **124** |
| Name from text + subject filter | Janus | 124 | 125 | 132 | **123** |

We also ran the public [Leo 0002](0002.amwf) through the same collection. It completed 39 routes with topic carry, 117 with the metadata link, 117 with the name from text and **126 with the subject filter**. The first and third turns stayed at 130 and 132 correct records across all four runs. The city count went from 39 to 117, 117 and 126. This checkpoint kept all 117 routes completed with the metadata link and gained nine.

**Topic carry** sends the runtime's query tokens directly. **Metadata link** adds the city from the previous selected capital record's link field on a follow-up. **Name from text** strips metadata from the results. After selecting a complete record, the adapter skips its first word and looks for a single distinct capitalized word absent from the question. If it finds one, it appends that name to the next search when the runtime carries the topic.

**Subject filter** takes the same set of up to eight results and keeps those whose first word matches the extracted name. If none match, all results stay eligible. This uses the collection's city-first wording. For Albania the search already found Tirana, but both voices chose Kukës. The subject filter retained Tirana. Both cities share a timezone, which is why the record ID matters.

Both voices completed ten more routes with the subject filter than with the metadata link. Each kept every previously successful route. The remaining 15 Leo and 16 Janus routes each missed at least one required record. The adapter saw the dialogue and the retrieved records. The evaluator checked the target IDs after each reply.

## What is in the weights?

### Original Leo releases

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

1. The runtime looks up the question and builds an island with up to twelve internal pairs and eight external records. It searches with up to 48 keys and checks the full accepted text of each external record. It keeps who said what in a bounded working history. A follow-up can carry the previous topic. The default window holds 24 successful exchanges.
2. Candidate answers include whole turns, external records and combinations of a local opening with source text. The BPE walk can move between passages when their recent token context agrees. It records both source positions and the words of the bridge.
3. Each candidate becomes a vector of 24 features measuring question overlap, continuity between sentences, repeated phrases, endings and other properties of the whole turn. Means and standard deviations come from the original training split.
4. All four experts read the vector. Each produces a proposal and a vote. The runtime blends their joint score with lexical coverage, anchoring and source relevance. The trace exposes where the answer came from.

The external interface accepts records from a caller. The included [field notebook](Fieldnotes.txt) is fiction. The reader can use another model or a database through the same [provider interface](demo-provider.js). The current runtime keeps working history in memory. Dialogue leaves the trained parameters frozen. An explicit [memory write](README.md#remember-one-observation) adds a selected observation to the dialogue of a new file. A [refit](refit.py) updates the learned parameters and preserves the dialogue.

### Whole replies and new combinations

A full answer is a valid candidate. During [training](#training) the intact turn is the target, and a cut or a splice is one of the alternatives. At inference, `What is a lighthouse?` and `What is a kettle?` each leave one eligible candidate in Leo 0002. The reader returns #1663 and #1950 respectively. The experts score each reply, but with a single eligible candidate there is no other winner to choose.

Try the same question twice in a fresh process.

```sh
node run.js --trace "What is memory?"
node run.js --trace --branch "What is memory?"
```

The default reader selects the complete Leo #28 from 13 options. Its opening is “The past reaching into the present and touching it.” With `--branch`, the reader joins #388 to #28 at “memory is” and returns this sentence.

> Every time a memory is rebuilt from fragments at the moment of recall, colored by who you are now, not who you were then.

In this example the bridge spans two BPE tokens. The opening “Every time” sets up a main clause that never arrives. The trace preserves both original sentences so the join can be inspected.

Why does the complete reply win by default? The reader gives #28 a base score of 6.95 and the bridge 5.22. Each score can move by at most 0.85 through the expert vote. Even with the strongest possible vote for the bridge and against the intact reply, #28 wins 6.10 to 6.07. [The ranking control](test-trace.js) checks this by saturating the two scores in opposite directions.

The flag `--branch` gives priority to bridges with query coverage above 0.999. When none qualify, all normally eligible answers remain in play.

[Replay](replay.js) asks every question on a checkpoint's own tape with the portable JavaScript scorer, an empty history and no external source. The default reader returned a whole reply for every question. We counted how often the eligible set included a BPE join, then tried `--branch` on those questions.

| Checkpoint | Questions | One option | Several options | Any BPE option | BPE wins with `--branch` |
| --- | ---: | ---: | ---: | ---: | ---: |
| Leo · public 0002 | 2,753 | 1,214 | 1,539 | 176 | 127 |
| Leo · NoTorch stage two | 2,753 | 1,214 | 1,539 | 176 | 127 |
| Janus · NoTorch stage two | 7,591 | 3,014 | 4,577 | 15 | 7 |

What would happen if we removed all whole replies from those candidate sets? Leo would have no answer on 2,577 questions and Janus on 7,576. Multiple options often mean a choice between several intact turns.

Run `node replay.js` for the public checkpoint. To compare local fits, pass their paths as additional arguments, for example `node replay.js 0002.amwf build/Leo.amwf build/Janus.amwf`. The report contains counts and filenames only.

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

The Leo input is [leo_train.jsonl](https://github.com/ariannamethod/leo2/blob/main/leo_train.jsonl), SHA-256 `f7f9450676ac327837491a384b7affe14beff07b2a4c63f8295e91b2dc8e2deb`. The trainer checks the input hash, reads role pairs, learns the byte merges, and verifies the token round trip. The vocabulary and index cover the full dialogue. The ranking split groups normalized questions. A group enters evaluation when the first eight hex digits of its SHA-256, interpreted as an integer, have remainder zero modulo five.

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

### Original Leo checkpoints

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
