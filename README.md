# netta.DoE

**The model lives in the weights. This repository runs it.**

A single AMWF file carries a dialogue, the byte vocabulary that gives it a voice, the boundaries between the human and Leo, and four trained experts that vote on whole replies. A question brings a small part of that dialogue into play. An outside source can join it for one turn or stay connected across a conversation.

[Model card](MODEL_CARD.md) · [Binary format](FORMAT.md) · [Engineering log](NETTADOELOG.md) · [Arianna Method Manifesto](ARIANNA_METHOD_MANIFESTO.md)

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

After [building the runtime](#build-and-check) and [placing the checkpoint](#speak), run these commands from the repository root. Add `--trace` to see the source fragments and the topic carried into the next question.

```sh
node run.js --notorch --model 0002.amwf "What is a lighthouse?"
node run.js --notorch --model 0002.amwf --branch --txt examples/Nerava.txt \
  "What is the Nerava lighthouse?" "How often does it flash?"
node run.js --notorch --model 0002.amwf --branch --txt examples/Nerava.txt \
  "How often does it flash?"
```

</details>

## Where the architecture lives

| Part | Responsibility |
| --- | --- |
| AMWF weights | Four width-16 experts, learned vote, feature normalization, 768 byte merges, 2,753 dialogue pairs, roles and postings |
| [Reader](amwf.js) and [runtime](engine.js) | Validate the file, select the island of relevant passages, build continuations, rank replies and keep separate user and Leo turns |
| [NoTorch](deps/notorch) | FP32 projections, tanh, four-way election and backward operations for training |
| [Python](train.py) | Prepare the corpus, build contrast groups, drive training through [the native bridge](model/notorch.py), update parameters with Adam and pack both stages |
| [AML](deps/aml) | JANUS.CALENDAR provides the instant and local Gregorian and Hebrew dates of a turn |
| [Source interface](demo-provider.js) | Connect a text file, a database or another model through the same asynchronous search function |

The format carries the learned tensors and dialogue data. The runtime owns execution, source selection and working memory. AMWF names the format. Islands names the reader.

## Build and check

Use a C11 compiler, make, Python 3.12 with NumPy and Node.js 22+. The tested NumPy version is 2.3.5. The two Git submodules follow the same layout as [Jovovich](https://github.com/ariannamethod/jovovich).

```sh
git clone --recurse-submodules https://github.com/ariannamethod/netta.DoE.git
cd netta.DoE
python3 -m pip install 'numpy==2.3.5'
make test
```

For an existing checkout, run `make deps` first. The synthetic checks work without a checkpoint. They exercise the four experts, the group loss, gradients, malformed input, a source-backed turn, the history boundary and local calendar transitions.

## Speak

Place the two checkpoints from [the private model repository](https://huggingface.co/ataeff/amwf) in this directory. The default is `0002.amwf`. A single checkpoint also works with `--model PATH`.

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

## Train and replay

```sh
make train CORPUS=/path/to/leo_train.jsonl
make reference CORPUS=/path/to/leo_train.jsonl
make test-snapshots
make test-full
make html
```

Training uses NoTorch by default. The historical NumPy implementation is available through `make reference`. Each run creates its own directory under `build/` with both AMWF files, unpacked tables and a training report. Use `node run.js --notorch --model build/<run>/0002.amwf` to speak with a new fit. The [model card](MODEL_CARD.md) records the exact corpus revision and the scores of each run.

`make test-snapshots` checks the released checkpoints and both scoring paths. `make test-full` also replays every corpus question and writes per-checkpoint reports under `build/`. `make html` creates a standalone local copy of Islands 0.4 containing both checkpoints. For the optional offline browser suite, install Python Playwright and run `CHROMIUM=/path/to/chromium make test-browser`.

Keep checkpoints, training data and generated HTML outside Git. The repository contains the reader template. The [engineering log](NETTADOELOG.md) tracks changes to this runtime. The inherited log name in [AGENTS.md](AGENTS.md) resolves to the same file.
