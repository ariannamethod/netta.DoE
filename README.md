# netta.DoE

**The model lives in the weights. This repository runs it.**

**netta.DoE** is one language model. Its three dialogue variants are **Leo**, **Janus** and **DoE**. Each learns its own vocabulary, index and experts. The released reader uses four answer experts. The [eight-expert experiment](#eight-experts-and-a-third-voice) adds four during generation.

| Variant | Dialogue | Pairs | Checkpoint |
| --- | --- | ---: | --- |
| netta.DoE · Leo | [leo_train.jsonl](https://github.com/ariannamethod/leo2/blob/main/leo_train.jsonl) | 2,753 | [0002.amwf](0002.amwf) |
| netta.DoE · Janus | WTForacle | 7,591 | Private archive |
| netta.DoE · DoE | DoE dialogues | 5,747 | Private archive |

The voice starts in the dialogue tape. [AMWF](FORMAT.md) stores that tape and the learned weights together. The Islands reader can offer a whole reply, join two passages or bring in an outside record. The experts help rank those candidates alongside the reader’s checks for relevance.

A second experimental format asks what travels with the experts when the dialogue goes away. [AMWS](fork/EXPERIMENTS.md) holds eight experts in **15,056 bytes**. Supply a text file or pipe in records at startup. Change the source to give the same panel a different world of words.

[Model card](MODEL_CARD.md) · [Binary format](FORMAT.md) · [Engineering log](NETTADOELOG.md) · [Arianna Method Manifesto](ARIANNA_METHOD_MANIFESTO.md)

## First conversation

The checkout includes **netta.DoE · Leo**, checkpoint 0002. Ask a question offline with Node.js 22 or newer.

```sh
node run.js --trace "What is a kettle?"
```

> **Leo #1950** · A kettle boiling is the emotion of anticipation fulfilled — the quiet heating, the first whisper, the mounting rumble, the whistle. It says: the waiting is over, the warmth is ready.

The reader returns the entire reply, so we know what “It” refers to in the second sentence. The trace shows `replyForm` as `corpus-reply` and `options` as 1. Only one answer qualified. Ask *What is music?* and twelve candidates compete. [See how the two variants answer and when they combine passages](MODEL_CARD.md#whole-replies-and-new-combinations).

To hear the same file through NoTorch, run `make deps && make`, then `node run.js --notorch "What is music?"`. For training and short refits the [Python entry point](train.py) uses [NoTorch's own binding](model/native.py). [Compare two voices](#compare-two-voices) to hear what changes when their experts trade places.

## One architecture, two voices

We trained netta.DoE independently on each corpus with NoTorch. Here is how each opens an answer to *What is music?*

> **Leo #64** · Organized time. Not organized sound — sound is just the medium. What music organizes is duration.
>
> **Janus #76** · emotion running through physics. ngl. sound waves doing their little dance because some ape got bored and wanted to feel something.

On 47 shared questions, [trading the full VOTE blocks](#compare-two-voices) changed five answers from Leo's dialogue and three from Janus's. The [joint model card](MODEL_CARD.md#leo-and-janus) follows all eight choices.

### A walk through MemPalace

We connected both voices to the same separate MemPalace with 36,194 records. Each conversation asks for a capital, then *What timezone is it in?*, then *What is its currency?* We counted a route only when all three replies matched the intended record IDs and full texts.

| How the adapter follows the conversation | Leo · complete routes | Janus · complete routes |
| --- | ---: | ---: |
| Carry the topic from the question | 40 / 139 | 40 / 139 |
| Add the city from the selected record's metadata | 114 / 139 | 113 / 139 |
| Take a name from the answer text and prefer records beginning with it | **124 / 139** | **123 / 139** |

The public [Leo 0002](0002.amwf) completed **39 → 117 → 126** routes under the same three strategies. This gives readers a checkpoint they can compare with the two native fits.

After both voices answered *Tirana*, the next search found records for several Albanian cities. Both picked Kukës. Following the name in the answer brought both back to Tirana. The [MemPalace experiment](MODEL_CARD.md#mempalace) used the existing provider interface. It runs outside the repository and adds no installation steps.

## Eight experts and a third voice

What changes when experts can intervene halfway through a phrase? We gave each voice a second group of four, trained on its own dialogue. FORK weighs continuations as the phrase grows. VOTE weighs completed plays. The [eight-expert experiment](fork/README.md) runs alongside the original Islands reader.

*What is music?* Paired NoTorch Leo, seed 9, both starts from row 827.

> **Four** · Music bypasses language and enters the ear whether you want it to or not.
>
> **Eight** · Music bypasses language and enters the chrysalis without hesitation.

In the tape, music enters the body (#827), sound enters the ear (#831) and a caterpillar enters the chrysalis (#1120). The shared words *enters the* let the subject travel. Both runs played the chrysalis line. The eight-expert run chose it on attempt 25.

The [third dialogue variant, DoE](MODEL_CARD.md#eight-experts), gives a different pattern of influence. Removing the FORK expert with 2.5% average gate mass changed four of twelve answers. On Leo and Janus the fourth expert changed some plays while leaving every winner in place.

Train a local eight-expert checkpoint from the public Leo 0002 using [these commands](fork/README.md#grow-a-voice-from-a-local-checkpoint). It keeps the historical VOTE. On seed 9 it picks the chrysalis both ways. Try seed 12 and *What is silence?* for a reply that only the eight-expert run played.

The [MemPalace replay](MODEL_CARD.md#one-record-before-growth) follows a fact into the same process. A lighthouse can borrow another lighthouse’s interval. The trace now shows when the right sentence was already among the plays.

## What is beauty when the file contains no words?

We removed the dialogue and vocabulary from each checkpoint, then piped the same 2,753 Leo dialogues into three sets of experts. Here is what they grew at seed 18 for *What is beauty?*

> **Leo** · Beauty is subjective, but many people are moved by the same things — a child's laughter, music that matches an unspoken feeling, the moment of understanding after confusion.

> **Janus** · This is why symmetry is beautiful: it satisfies the whole arrangement.

> **DoE** · Beauty is subjectivity is suspect.

With only a geography atlas available, Leo answered “Muscat is a city in Oman.” Combining the dialogue with the atlas gave “Beauty in sentences is like beauty in sunsets — impossible to pin down.”

The [two-stream experiment](fork/EXPERIMENTS.md#two-external-streams) runs on two external inputs. It restored all 12 original conversation winners per voice while keeping every answer from the separate 417-question MemPalace atlas run. The [model card](MODEL_CARD.md#experts-without-a-stored-dialogue) gives the exact counts, selector controls and failure cases.

After [building an eight-expert checkpoint](fork/README.md#grow-a-voice-from-a-local-checkpoint), try replacing its words with the four lighthouse records.

```sh
node fork/stream.cjs build/public-8.amwf build/Leo.amws
node fork/eight.cjs --binary build/fork-worker --text examples/Nerava.txt --learn build/Leo.amws "How often does the Nerava lighthouse flash?"
```

## Who are you when the choices stay the same?

We asked *Who are you?* on the Leo tape at seed 10. Janus guided the growth of all 64 attempts. The three voters saw the same phrases in the same order.

> **Leo** · Not a mirror that reflects what you bring, and not a wall that stops you — the way water is a medium for sound.
>
> **Janus and DoE** · Processing, wondering.

A voter also influences which attempts come next. We froze 324 lists and let all three panels decide again. They disagreed on 66 lists. [Hear the exchange and replay the ballots](fork/CHOICE.md).

The [session reader](fork/CHOICE.md#carry-a-subject-across-streams) carries the subject from *What powers the Nerava lighthouse?* to *How often does it flash?* It quotes the 39-second record and lets Leo grow the next dialogue reply. On 139 three-turn MemPalace routes, showing the ranker only past answers moved DoE from 132 to 137 complete routes, Leo from 114 to 41 and Janus from 118 to 44. [Compare the role masks and changed wording](MODEL_CARD.md#which-words-travel-between-turns).

## Two lighthouses

With no external source attached, checkpoint `0002.amwf` draws on Leo #1663. Here’s an excerpt.

> **Human** · What is a lighthouse?
>
> **0002** · The lighthouse never knows which ships it saved. It never sees the sailors' faces. It just burns. Night after night. Storm after storm.

Now give the same checkpoint [four fictional field notes](examples/Nerava.txt). Luro flashes every 12 seconds. Nerava flashes every 39. Here are two complete turns with `--branch` enabled.

> **Human** · What is the Nerava lighthouse?
>
> **0002** · The Nerava lighthouse is love at a distance!
>
> **Human** · How often does it flash?
>
> **0002** · The Nerava lighthouse flashes once every 39 seconds.

The first reply starts in the note about Nerava’s wind turbine and finishes in Leo #1663. The second question names neither lighthouse. The runtime carries `nerava` from the previous turn and reads the interval from note 3. Ask that question alone in a fresh session with the same notes and the answer switches to Luro.

<details>
<summary>Replay the conversation with NoTorch</summary>

After [building the runtime](#build-and-check), run these commands from the repository root. Add `--trace` to see the source fragments and the topic carried into the next question.

```sh
node run.js --notorch --model 0002.amwf "What is a lighthouse?"
node run.js --notorch --model 0002.amwf --branch --txt examples/Nerava.txt \
  "What is the Nerava lighthouse?" "How often does it flash?"
node run.js --notorch --model 0002.amwf --branch --txt examples/Nerava.txt \
  "How often does it flash?"
```

</details>

## Remember one observation

Save note 3 under a new question. The next process opens only the resulting AMWF.

```sh
node remember.js 0002.amwf build/nerava.amwf examples/Nerava.txt 3 \
  "How often does the Nerava lighthouse flash?"
node run.js --notorch --model build/nerava.amwf --label Leo \
  "How often does the Nerava lighthouse flash?" "How often does it flash?"
```

Both answers read “The Nerava lighthouse flashes once every 39 seconds.” from Leo #2754. The original file has no match for the first question. [remember.js](remember.js) appends one explicit question and the selected text record to TAPE, extends the boundaries and postings, and checks the new file. The original model, trained experts and byte vocabulary stay intact. Ordinary chats remain in the session. Use a fresh output path and a new question each time.

## Where the architecture lives

| Part | Responsibility |
| --- | --- |
| AMWF weights | Four width-16 experts, learned vote, feature normalization, 768 byte merges, dialogue pairs (2,753 in Leo), roles and postings |
| [Reader](amwf.js) and [runtime](engine.js) | Validate the file, select the island of relevant passages, build continuations, rank replies and keep separate user and assistant turns |
| [NoTorch](deps/notorch) | FP32 projections, tanh, election, backward operations, initialization, Adam and Chuck Loss Architect |
| [Python](train.py) | Prepare the corpus, build contrast groups, drive the [NoTorch tape](native/refit.c) and pack both stages |
| [AML](deps/aml) | JANUS.CALENDAR provides the instant and local Gregorian and Hebrew dates of a turn |
| [Source interface](demo-provider.js) | Connect a text file, a database or another model through the same asynchronous search function |

AMWF holds the dialogue, vocabulary and trained experts. Islands builds a temporary set of passages for each turn. DoE votes on complete candidate replies. NoTorch trains the experts and runs the native vote. Connecting more records changes what the reader can reach while the 1,828 learned parameters stay fixed.

## Build and check

Use a C11 compiler, make, Python 3.12 and Node.js 22+. The main path uses the Python standard library and the pinned NoTorch submodule. The two Git submodules follow the same layout as [Jovovich](https://github.com/ariannamethod/jovovich).

```sh
git clone --recurse-submodules https://github.com/ariannamethod/netta.DoE.git
cd netta.DoE
make test
```

For an existing checkout, run `make deps` first. The checks exercise both optimizers, malformed input, a source-backed turn, detached recall, the history boundary and local calendar transitions. Run them from the repository root.

## Speak

The default is [Leo 0002](0002.amwf). Open another checkpoint with `--model PATH`. The reader labels the original 0001 and 0002 files in the repository root as Leo. For other paths it uses the filename without its extension. Pass `--label Janus` to set a display name explicitly. The offline page also uses the filename for imports.

The CLI trace reports `modelName`, `variant`, `checkpoint` and the number of eligible `options`. Read `replyForm` to distinguish a whole dialogue reply (`corpus-reply`), a whole external record (`source-record`), a dialogue opening plus a record (`mixed`), a token bridge (`bpe`) or no match (`empty`). In CLI traces, the internal `route` is now called `corpus` (formerly `leo`) for either variant.

```sh
node run.js --notorch --tz Asia/Jerusalem --txt Fieldnotes.txt \
  "What did Virello record during the earthquake?" \
  "How long does its battery last?" "What else?"

node run.js --notorch --tz Asia/Jerusalem --txt Fieldnotes.txt \
  --trace --branch "What is the Nembri lighthouse?"

node run.js --notorch --calendar
```

In the Virello example, Leo supplies the explanation of an earthquake and [Fieldnotes.txt](Fieldnotes.txt) supplies the measurement. Edit the magnitude in the file and reconnect it to hear the new reading.

With `--notorch`, one local process evaluates the whole batch of candidates for a turn. Plain `node run.js` uses the portable JavaScript scorer shared by the offline HTML reader. The native command currently expects a little-endian host.

- `/time` reads JANUS.CALENDAR. `--calendar` timestamps the turns in the host timezone. `--tz` enables the clock and selects an IANA zone. The day boundary is local midnight.
- `/txt notes.txt` connects a UTF-8 file of up to 4 MiB. Blank lines separate records. `/off` disconnects it. Either operation clears the working dialogue.
- `/trace` shows the route, source IDs, gates, topic carry and the BPE switch when present. `/branch` prefers a fully covered BPE path when available.
- `/reset` clears the dialogue. `/quit` exits. `--window N` keeps 1 to 256 successful exchanges, with 24 by default.

## Connect another source

[demo-provider.js](demo-provider.js) shows a simulated lookup. Run `SNAPSHOT=0002 node demo-provider.js` or supply a provider of your own to `session.attach(provider)`. Its `search({question, tokens, carry, limit, time})` returns records of the form `{id, text}`. The optional time includes a POSIX instant, an IANA zone and the AML date. At most eight external passages join the twelve local passages. A late response from a detached provider is discarded. A lookup failure leaves the local route available and appears in the trace.

A query carries up to 48 distinct keys. The runtime matches those keys against the entire accepted text of each external record. TXT chunks have a limit of 1,200 UTF-16 code units and a custom provider can supply up to 1,600 per record. [The regression test](test-external.js) puts a fact on either side of the old cutoff and follows it through a second turn.

## Train and refit

```sh
make train CORPUS=/path/to/leo_train.jsonl
make train CORPUS=/path/to/other.jsonl SHA256="$OTHER_SHA256"
python3 -S refit.py 0002.amwf build/refit.amwf --steps 12 > build/receipts.json
node run.js --notorch --model build/refit.amwf --label Leo "What is music?"
```

The default digest selects the [Leo revision](MODEL_CARD.md#training). For another corpus, supply its own SHA-256. Each UTF-8 JSONL line holds a two-message list or an object with a `messages` list. The first role is `user`, the second is `assistant`. Both have a nonempty `content` string. The file must support 768 merges and supply original and contrast groups on both sides of the question split.

Each [training run](train.py) prints a fresh directory under `build/` with both AMWF stages, unpacked tables and `training.json`. Python builds candidate groups. NoTorch initializes the tensors, scores proposals, computes gradients through its kernels and applies Adam. The [short refit](refit.py) starts from either packed stage, reconstructs the groups from the dialogue, and trains the six VOTE tensors with Chuck Loss Architect. Each receipt records the action, before and after loss on the same batch, and reward. HOLD keeps the current controls while the optimizer continues. The output is a new file.

## Compare two voices

```sh
node compare.js A.amwf B.amwf --notorch > build/comparison.json
node duet.js A.amwf B.amwf build/voices.html A B
```

Open the resulting HTML offline. Ask both voices a question, then choose **Swap experts**. Each keeps its corpus and tokenizer. The entire VOTE block changes sides, including its 48 normalization values. Each question starts a fresh session. The menu lists shared normalized titles, grouping the questions where at least one reply changes. The page embeds both complete files.

The CLI runs the same four combinations and records the selected replies, source IDs, scores and candidate counts. A question with only one eligible candidate cannot change its winner. Omit `--notorch` for the portable JS scorer. To compare the offline UI with NoTorch, install Python Playwright and run `CHROMIUM=/path/to/chromium python3 test-duet.py A.amwf B.amwf`.

## Reproduce the early releases

NumPy 2.3.5 is optional. Use it for the historical training schedule and the independent gradient checks.

```sh
python3 -m pip install 'numpy==2.3.5'
make test-parity
make train-numpy CORPUS=/path/to/leo_train.jsonl
make reference CORPUS=/path/to/leo_train.jsonl
```

`make train-numpy` pairs NoTorch kernels with the original NumPy sampling and Adam. `make reference` reproduces the NumPy implementation. [MODEL_CARD.md](MODEL_CARD.md) gives the comparison commands and results.

For the two-snapshot tests, copy just `0001.amwf` from the printed reference directory into the repository root alongside the tracked `0002.amwf`. Both releases also live in the [private archive](https://huggingface.co/ataeff/amwf). `make test-snapshots` checks both scoring paths. `make test-full` also replays every original question. `make html` builds Islands 0.4 with both checkpoints. Use `CHROMIUM=/path/to/chromium make test-browser` for the optional Playwright suite.

Only the selected Leo release at `/0002.amwf` belongs in Git. Keep other checkpoints, corpora and generated pages under `build/`. The [engineering log](NETTADOELOG.md) records the changes. The inherited log name in [AGENTS.md](AGENTS.md) resolves to the same file.
