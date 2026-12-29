# Eight experts with a replaceable source

What does an expert carry away from its training dialogue? To hear it, give three panels the same words. Then keep one panel and change every word.

## A file that carries only the experts

[AMWS v1](../FORMAT.md#experimental-amws-v1) takes 15,056 bytes. The existing eight-expert trainer supplies both FP32 blocks. Run these commands from the repository root in a fresh build directory.

```sh
make deps
make fork-worker
python3 -S fork/train.py 0002.amwf build/public-8.amwf
node fork/stream.cjs build/public-8.amwf build/Leo.amws
node fork/eight.cjs --binary build/fork-worker --text examples/Nerava.txt --learn build/Leo.amws "How often does the Nerava lighthouse flash?"
```

Only the export command reads the AMWF file after training. The last command works with the AMWS file, worker, runtime, native NoTorch library and incoming text. Change 39 to 12 and 12 to 39 in the input. The selected interval follows Nerava in both runs.

```sh
sed -e 's/39 seconds/X seconds/' -e 's/12 seconds/39 seconds/' -e 's/X seconds/12 seconds/' examples/Nerava.txt |
  node fork/eight.cjs --binary build/fork-worker --text - --learn build/Leo.amws "How often does the Nerava lighthouse flash?"
```

A database adapter can emit a JSON array or one JSON object per line. This example supplies the whole input through stdin.

```sh
node fork/eight.cjs --binary build/fork-worker --records - --sentences --learn --json build/Leo.amws "What timezone is Kabul in?" <<'DATA'
{"id":"a","title":"Kabul timezone","text":"Kabul is a city in Afghanistan. Its timezone is Asia/Kabul."}
{"id":"b","title":"Lisbon timezone","text":"Lisbon is a city in Portugal. Its timezone is Europe/Lisbon."}
{"id":"c","title":"Portugal capital","text":"The capital of Portugal is Lisbon."}
DATA
```

- Each process consumes one finite snapshot through EOF. A new snapshot starts a new process. TXT uses blank-line paragraphs, falling back to individual lines for a single block. A block starting with `# ` is a comment.
- `text` supplies speech. The optional `title` supplies retrieval cues, defaulting to the text. A missing `id` becomes the one-based row number. IDs must be unique. The input limit is 8 MiB of UTF-8 and 2 to 32,000 records. Each title and text must fit 65,536 bytes. The expanded dialogue is bounded by the Leo2 ceiling of 16 MiB.
- `--sentences` splits on whitespace after a period, exclamation point or question mark. Each span in a multi-sentence record inherits the title plus its own text. The trace encodes its ID as a JSON pair of original ID and one-based sentence number. Sentence boundaries can cut abbreviations.
- The worker grows byte merges, transitions and credit from the snapshot. The question stays out of the tape. A private temporary directory holds the JSONL tape and FORK block during the run. The CLI removes it on exit. Traces include input-derived text.
- The four-expert control and the arm with FORK get the same seed and 64 attempts each. The next question gets the next seed. The worker resets the conversation between questions.

## Temporary weights

`--learn` fits a small ranking layer on the supplied stream, or on the retrieved records with `--island records.json --focus`. The four VOTE gates weight eight features measuring coverage of words, adjacent pairs, numbers and their neighbors, plus foreign and missing numbers. The outer product has 32 coordinates. The fixed experts keep their original weights.

[learn.cjs](learn.cjs) takes up to 256 evenly spaced source rows. For each usable row it compares the original with a neighboring record, a prefix, a rotation and a numeric perturbation, dropping identical token sequences. [learn.py](learn.py) starts from zeros and minimizes pairwise logistic loss with 32 full-batch NoTorch SGD steps at 1.5. The training matrix depends on the supplied records and VOTE gates. Queries and attempts enter later.

In stream mode a query uses at most 48 distinct keys. Matching titles contribute inverse log frequency. Ties across documents leave the original winner in place. Ties within one document go to the unique span with the largest fraction of its own terms covered by the query. In focused mode Islands supplies the reference. Only a strictly higher score can replace the free winner. All challengers come from the completed plays.

`learned` gives the pair count, parameter count and coefficient digest. Each row keeps `freeReply` and the final `reply`. With a reference, `selection` reports its ID, the chosen attempt, the margin over the free answer and the first `exactAttempt` matching the reference, if any. A simple control takes that exact attempt when present and otherwise keeps the free reply. The learned layer can pick a different partial answer.

## One dialogue, three panels

In an isolated directory without any AMWF, we sent all 2,753 Leo question and answer pairs via stdin. The paired native Leo export reproduced all 1,536 recorded plays, their origins, vote counts, FORK measurements and 24 winners from the original 12 paired prompts. We then switched both banks together. The eight-expert answers differed across panels on three prompts, *Who are you?*, *What is truth?* and *What is beauty?*

At seed 18 all three had exactly the same Leo text available. The free answers to *What is beauty?* were

- **Leo** — “Beauty is subjective, but many people are moved by the same things — a child's laughter, music that matches an unspoken feeling, the moment of understanding after confusion.”
- **Janus** — “This is why symmetry is beautiful: it satisfies the whole arrangement.”
- **DoE** — “Beauty is subjectivity is suspect.”

All three sentences were assembled during growth. The historical public 0002 and the paired native Leo fit have different VOTE blocks. Use the paired native fit to reproduce this comparison. For any local v2 file, compare the regular run and the streamed one with the same weights.

```sh
node fork/eight.cjs --binary build/fork-worker --test build/public-8.amwf
node fork/codec.cjs build/public-8.amwf build/paired.jsonl
node -e 'const fs=require("node:fs"); for(const line of fs.readFileSync("build/paired.jsonl","utf8").trim().split("\n")){const [q,a]=JSON.parse(line).messages;console.log(JSON.stringify({title:q.content,text:a.content}))}' |
  node fork/eight.cjs --binary build/fork-worker --records - --test build/Leo.amws
```

On the same dialogue stream, learning changed 2 Leo, 1 Janus and 1 DoE free answers out of 12 each. The kettle acquired a comparison about an atom in the Janus answer. We keep learning opt-in for factual runs.

## Two external streams

The [two-source reader](route.cjs) takes an external dialogue snapshot and a separate fact snapshot. Both use the records format above. One path can be `-` for stdin. A query sharing at least two distinct keys with the same fact title goes to the fact stream with sentence windows and learning. Everything else uses the dialogue stream in free mode. This lexical rule runs before growth. The wrapper batches adjacent questions for one source, preserves the seed sequence, and emits JSONL with one result per arm. Each batch starts a new worker. Its output buffer is limited to 128 MiB.

```sh
node fork/route.cjs build/fork-worker build/Leo.amws dialogue.jsonl facts.jsonl 7 "What is beauty?" "What timezone is Kabul in?"
```

### MemPalace

We read 417 records by ID from the existing 36,194-record MemPalace atlas in read-only mode. The database supplied the text. The worker consumed a JSON snapshot on stdin. There were 139 ordered triples of capital, city and currency records. For each triple we asked “What is the capital of {country}?”, “What timezone is {city} in?” and “What currency does {country} use?” on separate turns. The city name was supplied in the question. The [earlier conversation test](../MODEL_CARD.md#mempalace) asked follow-ups instead.

The score counts exact target sentences. For intact records the target is the complete record. For windows it is the first sentence of the capital and currency records and the second sentence of the city record. Each cell gives the free and learned totals for the eight-expert arm. Seeds run from 7 to 423. The last column counts questions with the target somewhere among the attempts.

| Snapshot | Leo | Janus | DoE | Target available |
| --- | ---: | ---: | ---: | ---: |
| 417 records, text as title | 257 → 276 | 255 → 276 | 262 → 276 | 276 |
| 417 records, short titles | 178 → 276 | 176 → 276 | 193 → 276 | 276 |
| 695 windows, text as title | 214 → 356 | 215 → 356 | 233 → 356 | 362 |
| 695 windows, short titles | 230 → 369 | 224 → 369 | 248 → 369 | 390 |

Short titles were “{country} capital”, “{city} timezone” and “{country} currency”. The intact city record contains three sentences. Its first sentence names the city, its second gives the timezone and its third gives coordinates. No intact city record appeared in the pools. After splitting, a shared title still tied three sentences. Breaking ties inside a document by span coverage raised the learned short-title totals from 275, 275 and 288 to 369 each.

The direct exact-attempt control also scored 369 for each panel with short titles and 356 with text titles. The first fitted scorer differed from this control on 8, 8 and 7 short-title replies. Every difference promoted a verbatim answer from another record while the requested sentence was missing from the pool. For *What timezone is Minsk in?*, the direct fallback kept “Minsk is a city in Belarus.” The fitted scorer preferred “Its timezone is Asia/Thimphu.” We now bar verbatim rivals from displacing the free winner. The trace preserves the rejected attempt number in `selection.blockedAttempt`. The corrected scorer and the direct control agree on every answer in both window conditions. The fallback can still miss the question. On the [seven-record Nerava test](beacon.cjs), all three panels saw the correct focused sentence in every pool, including after swapping the two intervals. Across seeds 0 to 15, two interval assignments and three eight-expert panels, free scoring selected it 32/96 times. Learning and direct exact selection both scored 96/96. The original plays and FORK measurements matched on every run.

### Mixing versus routing

We placed the 12 dialogue prompts before the 417 explicit atlas questions. Fact seeds are now 19 to 435. Each condition uses identical question order and seeds. The mix put all 2,753 dialogue rows before the 417 keyed facts and split both into 15,759 sentence windows. The routed condition kept the dialogue pairs intact and split only the facts.

| Eight-expert panel | Atlas alone | Mixed, free | Mixed, learned | Routed, learned | Dialogue winners preserved by routing |
| --- | ---: | ---: | ---: | ---: | ---: |
| Leo | 371 | 67 | 280 | 371 | 12/12 |
| Janus | 372 | 70 | 275 | 372 | 12/12 |
| DoE | 371 | 74 | 283 | 371 | 12/12 |

The mixed pools contained 295, 293 and 301 target sentences. Direct exact selection tied the fitted totals again. In the routed run all 417 fact replies matched each corresponding atlas-only reply. All 12 dialogue replies matched the free dialogue-only run for each panel. These prompts separate cleanly by title overlap. Short follow-ups such as “And there?” have no two-key cue.

With the keyed atlas alone, *What is beauty?* at seed 18 got “Muscat is a city in Oman.” from Leo. With the mixture it got “Beauty in sentences is like beauty in sunsets — impossible to pin down.” The route restored the original Leo answer above.

## Number of experts

```sh
python3 -S fork/roster.py build/public-8.amwf
node fork/eight.cjs --binary build/fork-worker --active 3 --test build/public-8.amwf
node fork/eight.cjs --binary build/fork-worker --active 134 --test build/public-8.amwf
```

The four VOTE experts stay active. FORK IDs stay fixed from 1 through 4. `--active 134` keeps three proposals and renormalizes their gate mass. All four outputs are still computed. The telemetry records gates before masking. The default uses all eight.

[roster.py](roster.py) measures all 15 nonempty FORK masks against observed next moves on the [continuation audit](check_forks.py). Five folds keep transitive duplicates of normalized questions and answers together. At each size, four folds select a mask by accuracy, breaking ties by mean negative log likelihood. The fifth scores the selected mask. Each fold takes its turn. Tied best predictions receive fractional credit. This measures next moves at eligible branches. The table uses the previously studied evaluation partition.

| Panel | Positions | 5 active | 6 active | 7 active | 8 active |
| --- | ---: | ---: | ---: | ---: | ---: |
| Leo | 282 | 65.25% | 63.83% | 63.83% | 64.54% |
| Janus | 3,171 | 55.74% | 56.86% | 56.92% | 56.70% |
| DoE | 12,948 | 53.42% | 55.19% | 55.71% | 55.84% |
| Equal weight per voice | | 58.14% | 58.62% | 58.82% | 59.03% |

Every five-expert Leo fold chose FORK 3. Its margin over all eight amounts to two positions. Janus chose 134 in every seven-expert fold. Letting the four development folds also choose the size produced 58.86% with individual masks, 58.82% with a shared size and 58.99% with a shared mask. Keep all eight as the default and use smaller panels as controls.

## Does a smaller dialogue make experts more influential?

[Sample](sample.cjs) sorts zero-based row positions by SHA-256 of `netta-size-v1/DRAW/POSITION`, takes a prefix, then restores tape order. The byte budget counts UTF-8 question and answer bytes. A larger prefix contains all rows of a smaller prefix for that draw. In traces the opening row refers to the original tape.

```sh
python3 -S fork/size.py build/public-8.amwf
python3 -S fork/size.py build/public-8.amwf --sample 1376:1
python3 -S fork/size.py build/public-8.amwf --sample 1172531b:1
python3 -S fork/size.py build/public-8.amwf --sample 2753:1 --refit
```

[size.py](size.py) repeats the twelve prompts three times with seeds 7 through 42. The measure is how often adding FORK changes the winner. Each shortened condition pools draws 1 to 4. Full tapes run once. Frozen runs keep both original panels. Nine refits rebuild the vocabulary, train both NoTorch VOTE stages and fit FORK on 8,322 panels per draw. The full native Leo refit reproduced its v2 checkpoint byte for byte.

| Dialogue used in growth | Leo | Janus | DoE |
| --- | ---: | ---: | ---: |
| Full, frozen | 13/36 | 14/36 | 17/36 |
| 1,376 pairs, frozen | 19/144 | 15/144 | 57/144 |
| 2,753 pairs, frozen | 13/36 | 29/144 | 64/144 |
| 1,172,531-byte ceiling, frozen | 13/36 | 40/144 | 56/144 |
| 2,753 pairs, both stages and FORK refit | 13/36 | 27/144 | 66/144 |

The three full dialogue sizes were 1,172,531, 2,557,106 and 5,027,344 bytes. Cutting Leo to 1,376 pairs reduced the mean branch count per eight-expert prompt from 90.4 to 44.8. The fraction of changed answers fell from 36.1% to 13.2%. At matched pair counts with new fits it was 36.1%, 18.8% and 45.8%. The amount of choice available during growth varies considerably even at equal dialogue counts.
