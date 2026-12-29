# netta.DoE engineering log

Record each change here, newest first. Include the affected path, the check that exercises it, and the observed result. The [model card](MODEL_CARD.md) tracks the checkpoints and the [README](README.md) describes the runtime.

## 2026-12-29 · 002 · Two lighthouses

- Added a verbatim excerpt and two complete turns from `0002.amwf` to the [README](README.md#two-lighthouses). The [four fictional records](examples/Nerava.txt) put Luro first so that the follow-up has a competing match.
- Replayed the three README commands with NoTorch and the portable JS scorer. The branch joins Nerava record 4 to Leo #1663 at “lighthouse is”. The follow-up carries `nerava` and returns 39 seconds from record 3. In a fresh session the same question returns 12 seconds from record 1. Both backends agreed on the text and sources.

## 2026-12-29 · 001 · AMWF reader, NoTorch training and AML time

### Runtime

- Moved the Islands 0.4 reader, local source adapter, CLI, HTML template and training code into netta.DoE. The two released snapshots remain in the private model repository. AMWF v1 holds dialogue roles, byte BPE, postings and all four learned experts in one file.
- Linked NoTorch at `ea2ab54f4c4f2bd50f1b6feb2145498fc707711a` and AML at `a88c51062f85d302067509ab62cad465b8a6509a`. The submodule paths follow Jovovich. Copied the Manifesto and AGENTS.md verbatim from the NoTorch pin.
- The native reader scores one batch per turn. Each inference comparison includes one score, four gates and four proposals. The browser retains the portable JS path.
- Added AML time through the compiled JANUS.CALENDAR WebAssembly module. Each timestamped exchange keeps both calendar faces and a POSIX instant. The provider receives a copy. Tested the Jerusalem midnight boundary, winter and summer offsets, a negative timestamp, source replacement and the recorded time.
- The complete-turn reader retains full native answers. Explicit branch preference can join two passages through a shared BPE context. Both paths preserve source IDs.

### Training and checks

Linux x86-64, Python 3.12.16, NumPy 2.3.5, Node 24.24.0. Both fits used the corpus digest in [MODEL_CARD.md](MODEL_CARD.md).

- `make train` and `make reference` each ran two 14-epoch stages from scratch. A first port restarted seed 7 after matrix initialization and returned 463 and 450 wins on the original panel. Continuing the original generator fixed the order. Both reference hashes then matched the releases.
- `python3 check_fits.py <native-run> <reference-run>` compared 3,326 intact-versus-alternative decisions at each stage. Zero decisions changed across 6,652 comparisons. The NoTorch loss fell from 1.20710 to 0.44653 in stage one and from 0.74246 to 0.64969 in stage two. The second stage includes additional contrast groups.
- `make test` compared the native gradient with the reference for groups of four and five candidates and checked a central difference in each of the six trainable tensors. Maximum absolute gradient error was 2.24e-8. An invalid normalization scale and a NaN input both triggered rejection.
- `make test-full` checked 49,554 scalar outputs per snapshot against JS across all 2,753 questions paired with an original and a shifted answer. Maximum absolute errors were 3.75e-6 and 4.60e-6 rounded up. The six-turn native and JS dialogue checks selected identical text and provenance. Corpus replay found 127 new BPE combinations per file under branch preference.
- `make test-browser` ran the generated reader offline in Chromium at widths 1190, 820 and 390. Editing Virello from 4.7 to 5.3 changed its reading. The follow-ups retained the station, battery and location. Model switching, malformed-file recovery and role export passed. The browser made zero subrequests.
