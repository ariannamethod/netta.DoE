# Eight experts in netta.DoE

Four experts influence the next move as a phrase grows. Four evaluate an eligible answer once it has an ending. They use separate NoTorch fits. [Hear the voices and compare their choices](../MODEL_CARD.md#eight-experts).

[Run the experts with an external stream](EXPERIMENTS.md) to export an AMWS file, pipe in a fresh dialogue or atlas and fit a temporary selector. The same guide covers active expert IDs, five-fold roster comparisons and matched-size refits.

[Freeze a list of attempts and change the voter](CHOICE.md), or carry a subject across two external streams. The session reader exposes the source ID for a quotation, a separate dialogue path and an unresolved state.

## Grow a voice from a local checkpoint

From the repository root, use Node.js 22+, Python 3, a C11 compiler and a little-endian host. The public Leo checkpoint supplies the dialogue and the original four answer experts.

```sh
make deps
make fork-worker
python3 -S fork/train.py 0002.amwf build/public-8.amwf
node fork/eight.cjs --binary build/fork-worker --seed 12 build/public-8.amwf "What is silence?"
node fork/ablate.cjs build/fork-worker build/public-8.amwf
python3 -S fork/check_forks.py build/public-8.amwf
make fork-test
```

The worker target builds the native NoTorch library and obtains [one pinned Leo2 source file](https://github.com/ariannamethod/leo2/blob/49b75c7ec781a2d61eea8053f31ce7c94841c661/leo.c). For an offline build with dependencies present, set `LEO_SRC` to that file. [build.py](build.py) checks the SHA-256 and each insertion point before compiling a temporary translation unit. The source and the input checkpoint stay intact. Pick a fresh destination for the checkpoint and its adjacent JSON training receipt.

Run `node fork/eight.cjs --test build/public-8.amwf` to compile the portable C scorer on demand. Add `--native build/libdoe.so` to link NoTorch instead. All modes score finished answers through the existing JavaScript VOTE. Each prompt runs twice with fresh dialogue, the same seed and a budget of 64 plays. The next prompt increments the seed. `--music` repeats one question with seeds 0 through 31. `--test` reads [twelve prompts](questions.txt) starting at 7. `--json` returns the attempts, opening row, winning text, vote counts, gate sums over scored exits, first redirected draw and checkpoint digests. Keep traces with their originating data.

## What each expert sees

1. The [codec](codec.cjs) validates the outer [AMWF v2](../FORMAT.md#experimental-amwf-v2) and decodes its complete v1 dialogue. Leo2 grows units from bytes over the eligible dialogue, with up to 8,192 merges. The original v1 tokenizer is used to read the tape. Only response text supplies speech transitions.
2. [panels.py](panels.py) groups repeated normalized questions and repeated normalized answers transitively. A stable hash assigns components to support, training or evaluation in 11, 6 and 3 of 20 buckets. Merges see the eligible tape. Only support rows supply transition counts for fitting and the continuation audit.
3. A training example needs a prefix, the observed next unit and three alternative allowed units. The teacher tries suffixes of length three, two and one in order, with up to 20 panels per answer. [The 24 features](fork.h) include support counts, cue overlap, recurrence and byte boundaries. The candidate index and target label stay outside the network. Training uses up to 16,000 panels, ten epochs of grouped cross-entropy, batch 96, Adam at 0.004 and fixed seeds. `--cap` changes the panel budget.
4. At inference, the worker asks FORK about each legal next unit when a choice exists. Its score relative to the mean changes the original mass by a factor of `2^tanh((score - mean)/2)`. The draw uses the same random number. The question supplies cues. Speech units come from the tape. On eligible completed plays, VOTE multiplies reward by `2^tanh(score/4)`. Both multipliers lie between one half and two.
5. `--omit 1` through `--omit 4` remove one FORK proposal and renormalize the surviving gates at each choice. Telemetry reports the gates before masking. [ablate.cjs](ablate.cjs) replays each omission and checks the entire four-expert control for equality. `--fork-from other-8.amwf` keeps the original dialogue and VOTE while swapping the continuation network and its normalization. [check_forks.py](check_forks.py) accepts multiple v2 paths for the cross-corpus audit.

## Give the generator an island

A provider can freeze up to eight records as a UTF-8 JSON array with distinct string IDs, text and optional titles. The file limit is 64 KiB. A record has up to 1,600 characters per text field on a single line. A missing title defaults to the record text. The CLI appends these pairs to a temporary tape before growth. One run uses one fixed island. Removing the flag starts from the embedded tape again.

```sh
node fork/beacon.cjs build/fork-worker build/public-8.amwf 16
node fork/eight.cjs --binary build/fork-worker --json --island records.json --focus build/public-8.amwf "How often does the Nerava lighthouse flash?"
```

[beacon.cjs](beacon.cjs) rebuilds the seven public records in retrieval order, swaps the intervals of two lighthouses in a second run and detaches the records in a third. It needs no MemPalace installation.

- `--island` grows with every supplied record. `--focus` asks Islands to select a complete source record for one distinct question first. A local win, a join or a miss leaves the tape alone.
- `startRecord` identifies where a play began. `evidence` gives the first attempt and verbatim text of each supplied record actually spoken in full. `exactRecords` identifies matches to the final answer.
- `--focus --quote-credit` lets an exact play of the selected record challenge the winner after generation. It refunds Leo2’s copy penalty for that comparison alone. The challenger must win strictly. A successful challenge adds a `restored` trace. The replay checks that all attempts and FORK decisions stayed identical.
- For ordinary interactive retrieval use `node run.js --model build/public-8.amwf --txt examples/Nerava.txt`. This reads the inner v1 through Islands and reports the four active answer experts. The browser and memory writer still use v1.
