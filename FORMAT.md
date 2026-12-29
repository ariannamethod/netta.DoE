# AMWF v1

AMWF is the file format for netta.DoE checkpoints. Each file stores one variant’s dialogue in TAPE and its expert parameters and normalization values in VOTE. The reader supplies display names such as Leo and Janus. AMWF v1 has no field for the variant name.

Integers are little-endian. The 32-byte header follows the Python struct layout `<4sHHIIIHHHHI`. Fields are magic AMWF, format version 1, section count 6, file length in bytes, dialogue pair count, total token count, vocabulary size 1024, expert count 4, hidden width 16, feature count 24 and CRC32 of the directory.

Six directory entries start at byte 32. Each `<4sIII` entry holds a four-byte section name, absolute byte offset, byte length and CRC32 over that section. Payloads start on four-byte boundaries. The directory ends at byte 128.

| Tag | Encoding |
|---|---|
| VOTE | FP32 arrays in row-major order. Mean and standard deviation (24 each), read (24 × 64), bias, write and memory vote (4 × 16 each), input vote (24 × 4), vote bias (4). |
| MERG | 768 pairs of unsigned 16-bit token IDs. Bytes are IDs 0–255. Merge i produces ID 256+i. |
| ENDS | Exclusive cumulative token end offsets, unsigned 32-bit. Row 2i is human, row 2i+1 is assistant. The first start is zero. |
| WORD | Repeated records with layout `<IHH` and ASCII key. Byte offset into PAIR, number of postings, key byte length. |
| PAIR | Zero-based dialogue pair IDs as unsigned 16-bit values. |
| TAPE | Continuous 10-bit IDs packed least-significant bit first, no row padding. |

The loader reads the two bytes at floor(10i/8), shifts right by (10i mod 8) and masks to 10 bits. File and directory checks are implemented in amwf.js. Run `make test-full` to check each BPE round trip. To also compare every token against the unpacked tables from training, set `TABLES=build/<run>/model`.

## Experimental AMWF v2

The [eight-expert reader](fork/codec.cjs) wraps one complete v1 file. The original six blocks and checksums stay byte-identical. All numeric fields are little-endian.

| Offset | Size in bytes | Value |
| ---: | ---: | --- |
| 0 | 4 | ASCII AMWF |
| 4 | 2 | Version 2 |
| 6 | 2 | Eight experts |
| 8 | 4 | Total file length |
| 12 | 4 | Inner v1 length N |
| 16 | 32 | SHA-256 of the inner file followed by FORK, hashed together |
| 48 | 32 | SHA-256 of the inner file alone |
| 80 | N | Original AMWF v1 |
| 80 + N | 7,504 | FORK |

FORK contains 24 FP32 centers, 24 positive FP32 scales and 1,828 FP32 trainable scalars in VOTE order. All values must be finite. [Continuation features](fork/fork.h) have a different meaning from answer features. The two blocks have independent normalization and parameter values. Total overhead is 7,584 bytes. The Node CLI can use the inner file for Islands. [The paired worker](fork/README.md) activates both networks.

## Experimental AMWS v1

[AMWS](fork/stream.cjs) carries the numerical part of an eight-expert checkpoint. Each integer and FP32 scalar uses little-endian byte order.

| Offset | Bytes | Field |
| ---: | ---: | --- |
| 0 | 4 | ASCII AMWS |
| 4 | 2 | Version 1 |
| 6 | 2 | Expert count 8 |
| 8 | 4 | File length 15,056 |
| 12 | 4 | Block length 7,504 |
| 16 | 32 | SHA-256 over bytes 48 through 15,055 |
| 48 | 7,504 | Original VOTE block |
| 7,552 | 7,504 | Original FORK block |

Each block contains its 24 centers, 24 positive scales and 1,828 learned parameters. The reader checks every scalar for finiteness and enforces the exact length. The two blocks account for 3,656 learned parameters and 96 normalization values. There is no dialogue, vocabulary, merge list, index or voice name in the file. The file size describes storage. The worker also needs memory for input, learned units, transitions and plays.

The [stream experiment](fork/EXPERIMENTS.md) rebuilds the tape from caller-supplied records. The optional 32 temporary coefficients live for one invocation. The AMWF checkpoint, AMWS export and source stay intact.
