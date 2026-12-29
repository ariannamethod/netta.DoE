# netta.DoE engineering log

Record each change here, newest first. Include the affected path, the check that exercises it, and the observed result. The [model card](MODEL_CARD.md) tracks the checkpoints and the [README](README.md) describes the runtime.

## 2026-12-29 · 004 · Full source records, two voices and MemPalace

- The text provider indexed every distinct term. Candidate filtering considered the first 48 only. A lookup for Virello found the row on all seven fixtures. Before the fix the reader lost positions 49, 56, 100 and 220. The reader now examines every key in each bounded external record. The 48-key query limit, local title policy, 1,200-character TXT chunking and 1,600-character provider boundary stay in place.
- Added `node test-external.js [model.amwf ...]` to the runtime checks. It covers 1, 47, 48, 49, 56, 100 and 220, duplicate terms, long TXT, the raw boundary, the 1,024-unit question limit, a carried name with a competing record, a missing match and source detachment. Both scoring paths passed for the public checkpoint and two independent native fits. No checkpoint changed.
- Without a source, compared serialized turn results before and after the patch on 2,753 public Leo titles and 2,753 + 7,591 titles from the matched native pair. Zero differences across 13,097 runs. The portable scorer used a fresh history and enabled BPE walks. Native scorer, calendar, dialogue and offline UI checks also passed.
- Replayed the native Leo and Janus WTForacle fits on 47 shared questions. Swapping full VOTE changed five Leo and three Janus replies. The [joint model card](MODEL_CARD.md#what-travels-with-the-vote) lists the eight exchanges. On a common pool of 111 replies, both chose their own corpus on 39/47 questions. Equalizing only the log-length feature within each question reduced that to 12/47.
- Built a fresh MemPalace 3.12.1 SQLite collection with 36,194 records. The external harness repeated the 556 baseline and metadata-linked three-turn conversations byte for byte. Topic carry completed 40/139 routes per voice. Adding the city from the selected capital record completed 114 for Leo and 113 for Janus. Both NoTorch fits also passed the seven late-term fixtures and answered the follow-up about Nerava with 39 seconds.
- Repeated the routes with metadata removed. Extracting a name from the previous answer completed 114/139 and 113/139. Keeping records that begin with that name when available completed 124/139 and 123/139. Both gained the same ten routes and retained their earlier successes. The [MemPalace protocol](MODEL_CARD.md#mempalace) specifies the city-first record format and exact ID and text checks. All four strategies used the patched portable scorer. The adapters and collection remain external.
- Repeated all four strategies with the public Leo 0002 and the same 139 routes. Complete routes were 39, 117, 117 and 126. The last strategy kept all 117 metadata-linked successes and added nine. The portable scorer read the public file directly. The combined harness reproduced all 1,112 native-pair route outcomes across the four strategies.
- Rebuilt the historical snapshots with the reference trainer and verified both release hashes. Ran `make test-parity`, `make test-full`, `make test-browser` and `test-duet.py`. Both snapshot replays covered 2,753 titles. Offline Chromium agreed with the native scorer on 188 answers and source lists. The [README](README.md#a-walk-through-mempalace) and model card share the results. The public checkpoint remains Leo 0002.

## 2026-12-29 · 003 · NoTorch training, two voices and explicit recall

- Selected the original Leo `0002.amwf` as the single public checkpoint. Its 588,095 bytes match the reference rebuild and the SHA-256 in the model card. The default reader runs immediately after checkout. Additional checkpoints and generated readers stay local.
- The Python entry point imports NoTorch through `model/native.py`. The pinned binding loads the CPU library plus the AMWF loss and optimizer bridge. Both `make train` and `python3 -S refit.py` ran without site packages. Each of the two native training runs repeated byte for byte across both stages, including the training reports. The historical NumPy path and hybrid path also repeated. No submodule pin changed.
- On the fixed historical Leo controls, native stage two scored 456/569 and 196/350 against 457/569 and 203/350 in the release. The native run changed initialization, sampler and Adam epsilon. The hybrid preserved all 6,652 comparisons across the two stages. `make test-parity` checked projections, gradients and finite differences. Maximum absolute forward and gradient errors were 1.35e-7 and 2.24e-8 or smaller.
- `compare.js` and `duet.js` exchange VOTE in fresh sessions with independent corpora. In the local two-corpus check, both files answered all 47 shared titles. Of the 34 and 43 questions with multiple eligible candidates, swapping VOTE changed 5 and 3 respective winners. `test-duet.py` matched all 188 answers and source lists between the offline browser and native scorer. The two models and full per-question traces stay in the local comparison bundle.
- The learned Chuck refit on the release produced 12 HOLD receipts with parameter updates. The same 202/256 held-out groups won before and after. The AMWF payload following VOTE was byte-identical. A separate memory operation added Nerava record 3 as pair 2754 in a new file. It grew by 104 bytes. Both readers found the 39-second interval with no attached provider. Tests reject duplicate questions and compare every previous token, the entire vocabulary and VOTE.
- `make test-full` replayed all 2,753 questions on both releases. `make test-browser` initially encountered a content security policy error in Playwright's string predicate for the model selector. Replaced it with a locator value assertion. Both browser suites passed offline at 390, 820 and 1,190 pixels. The page policy is unchanged.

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
