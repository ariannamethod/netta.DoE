# netta.DoE

Speech begins in [NETTA Body 1](https://github.com/ariannamethod/netta/tree/4842b460596ee8026584f2edc2c6820d2d3694a6). This first baseline grows units from one world, samples within lived continuations and checks each step against that world. The first sentence is the only possible utterance.

[Manifesto](ARIANNA_METHOD_MANIFESTO.md) · [Engineering log](NETTADOELOG.md)

## Run

Use Python 3.10+, Make and a C11 compiler.

```sh
git submodule update --init deps/netta
make
python3 speech.py --seed 7
make test
make census
```

The default world is NETTA's own `netta.txt`. Use `--world path/to/world.txt` for a UTF-8 world with sentence starts. The model draws its opening from the world. There is no prompt, dialogue reader, stored answer lookup, external fact route or trained DoE panel in this baseline. The NoTorch and AML pins remain available for subsequent work.

## What may be spoken

1. The pinned C mouth grows its own units and samples a stream at order four. After one forced continuation, the [exit law](https://github.com/ariannamethod/netta/blob/4842b460596ee8026584f2edc2c6820d2d3694a6/MOUTH_PROTOCOL_A3.md) closes the old continuation when a real alternative exists.
2. A separately implemented C reader rebuilds the inventory, checks the trace and prices the full stream. It rejects a stream at or above 50% byte coverage by exact runs of 32 bytes or more.
3. The public command takes the first sentence up to the first period, exclamation mark, question mark or line break. It withholds the turn if the opening is incomplete, empty, found anywhere in the world as bytes or normalized words, or shares even one exact 32-byte window with it. Normalization applies NFKC, case folding and word separation. Shorter fragments can recur.
4. Standard output carries only the admitted sentence. Exit 2 means no speech. Exit 1 means a generation or verification error. A refusal ends the turn. There is no second draw or later sentence to substitute.

`make census` records the full raw streams, token traces and reader reports under a fresh local `build/census-*` directory. It compares both speech and traces across restarts for plain, live and shuffled Court 4 advice. The public command uses the plain mouth. A reader pass and permission to emit the opening are reported separately.
