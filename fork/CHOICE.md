# Who gets to choose?

## The same 64 attempts

On the public Leo dialogue at seed 10, with Janus FORK and *Who are you?*, three runs produced identical ordered attempts and origins.

> **Leo VOTE** · Not a mirror that reflects what you bring, and not a wall that stops you — the way water is a medium for sound.
>
> **Janus VOTE and DoE VOTE** · Processing, wondering.

With Leo or DoE supplying FORK instead, the short reply disappeared from both of those voters’ lists. Sometimes a choice moves because the options move.

[Run the public build and AMWS export first](EXPERIMENTS.md#a-file-that-carries-only-the-experts). From the repository root, prepare one external tape in a fresh build directory.

```sh
node fork/codec.cjs 0002.amwf build/leo-rows.jsonl
node -e 'const fs=require("node:fs"); let i=0; for(const line of fs.readFileSync("build/leo-rows.jsonl","utf8").trim().split("\n")){const [q,a]=JSON.parse(line).messages;console.log(JSON.stringify({id:String(++i),title:q.content,text:a.content}))}' > build/dialogue.jsonl
node fork/eight.cjs --binary build/fork-worker --records build/dialogue.jsonl --json --ballots --seed 10 build/Leo.amws "Who are you?"
```

[Cross](cross.cjs) accepts two or more locally supplied AMWS panels with distinct file stems. This run used the three archived panels. The public checkout can run the single-panel check above and [the new tests](test-choice.cjs) with a public refit.

```sh
node fork/cross.cjs build/fork-worker build/dialogue.jsonl 3 build/Leo.amws build/Janus.amws build/DoE.amws > build/cross.json
```

[Answer scoring](vote.h) receives a reward before Leo2 updates its best intact path and replay trials in the [pinned search](https://github.com/ariannamethod/leo2/blob/49b75c7ec781a2d61eea8053f31ce7c94841c661/leo.c#L6136-L6150). A new VOTE can already affect later attempts. The optional trace records the reward immediately before multiplication for each eligible play. Duplicate plays skipped by the search have no ballot. For a final decision on a frozen list, keep those rewards, eligibility and order fixed, apply each panel’s multiplier `2 ** tanh(score / 4)` and retain the first maximum. Earlier decisions remain those of the original run.

We used Node.js 24.24.0 on Linux x86-64, the native worker and two FP32 banks per run. We repeated the [twelve questions](questions.txt) three times on the 2,753 Leo pairs, advancing seeds 7 through 42. The 9 combinations × 36 requests gave 324 eight-expert runs and 20,729 recorded attempts with a budget of 64 each. Replaying each list with its own VOTE recovered **324/324** winners. Enabling the trace preserved all 324 winners and all ordered play digests from the uninstrumented run.

| In three live runs | Triples | Same ordered plays and origins | Different winners | Some winner absent from a rival list |
| --- | ---: | ---: | ---: | ---: |
| Same FORK, vary VOTE | 108 | 25 | 36 | 22 |
| Same VOTE, vary FORK | 108 | 2 | 39 | 39 |

Five of the 25 identical-list VOTE triples changed winners. With the final decision isolated, at least two voters disagreed on **66/324** lists. Each list has two alternative voters. In **99/648** substitutions, the new final vote changed the original winner. In **87/648**, the new final vote differed from running that same replacement voter throughout search. The two comparisons have different reference answers.

## Carry a subject across streams

The [stateless router](route.cjs) asks for two matching title keys per question. *How often does it flash?* supplies just one. Run the [session reader](thread.cjs) on the same dialogue and an external text.

```sh
node fork/thread.cjs build/fork-worker build/Leo.amws build/dialogue.jsonl examples/Nerava.txt 16 \
  "What powers the Nerava lighthouse?" "How often does it flash?" "What is beauty?" "How often does it flash?"
node fork/routes.cjs build/Leo.amws
make fork-test
```

1. The first two turns quote records 4 and 3, the turbine and the 39-second flash. Each answer has its exact ID and `form: "quote"`.
2. Beauty gets the eight-expert dialogue worker at seed 18 with `form: "growth"`. This clears the factual history. Its winner matches a standalone dialogue run.
3. The last question is unresolved. The same happens when the source gives an interval for Luro and no evidence for its power supply. Repeating the same evidence does not push the subject out of memory.

For programmatic use, call `session(panel(file), provider, policy)` and await each `ask(q)` in order. A provider accepts an array of terms and returns records with string ID, text and optional title. Use `reset()` at source or session boundaries. The CLI accepts the same [record formats](EXPERIMENTS.md#a-file-that-carries-only-the-experts), or a facts path ending in `.txt`. It runs the dialogue fallback for a dialogue decision. The library returns the routing decision to its caller.

The session keeps at most two accepted question and answer pairs. An English pronoun cue opens retrieval with current terms, terms introduced by the previous answer and the preceding question. A second request can reach the older question. Each request has at most 48 keys. The local index covers the full record. The ranker only considers records sharing a current key. Missing evidence, partial matches and tied leaders can leave a question unresolved. Bare *And there?* has no attribute key and stays unresolved.

[Training](lessons.cjs) provides 28 small authored examples, yielding 67 pairwise preferences including abstentions. [NoTorch](learn.py) fits 32 temporary FP32 coefficients from zero in 32 full-batch logistic SGD steps at 1.5. The first 20 features track field coverage, question and answer overlap by role, support in a separate sentence and word placement. Twelve interactions use the four VOTE gates. This fit chooses a record before speech. The earlier [play selector](EXPERIMENTS.md) scores already-grown replies. Both fits leave AMWS unchanged.

## MemPalace routes

We reopened the [36,194-record atlas](../MODEL_CARD.md#mempalace) read-only. Each lexical request returned up to eight results. The provider passed just IDs and text. IDs serve deduplication and evaluation. The ranker reads text. Each of 139 sessions asked for a country's capital, then *What timezone is it in?*, then *What is its currency?* The scorer checks the ID and complete text of each record. A complete route needs all three. We used this set during development. The first version completed 37, 40 and 125 routes for Leo, Janus and DoE. We preserved proper names in provider requests and added contrasts for names repeated inside fields, such as Kabul in Asia/Kabul.

| Policy | Capital | City | Currency | Complete / 139 |
| --- | ---: | ---: | ---: | ---: |
| Current keys alone | 131 | 0 | 0 | 0 |
| Equal overlap with history | 131 | 40 | 37 | 37 |
| Prefer newly introduced terms | 131 | 40 | 40 | 40 |
| Add position and independent support | 138 | 125 | 121 | 121 |
| Fit and score with uniform gates | 138 | 116 | 112 | 112 |
| Leo | 139 | 117 | 126 | 114 |
| Janus | 139 | 121 | 128 | 118 |
| DoE | 139 | 132 | 134 | 132 |

The stronger hand rule beats two of the three learned panels. The older 124-route subject-prefix run used a different retrieval procedure. On this run each policy carries its own accepted answers forward. We repeated the six native runs for both roles and answers alone in a fresh provider process. All 2,502 turn records matched.

### Which role carries the city?

Use `--policy` before the worker path. The options are `learned` (default), `questionOnly`, `answerOnly`, `independent`, `overlap`, `roles` and `structure`. Role masks affect ranking only. Retrieval still uses the full accepted history. For all three native voices the capital answers and ordered second-turn candidate IDs were identical across masks.

| Role visible to ranker | Leo | Janus | DoE |
| --- | ---: | ---: | ---: |
| Previous question only | 0 | 0 | 0 |
| Both roles | 114 | 118 | 132 |
| Previous answer only | 41 | 44 | 137 |

These are complete routes. DoE with answers alone recovered all 139 currencies. It selected Ottawa South for Ottawa and New Taipei City for Taipei. The extra five completed routes came from Djibouti, Gibraltar, Luxembourg, Monaco and Singapore. The capital repeats the country name. Masking the question makes that name count as newly introduced. On the same mask, Leo tied on 67 second turns and Janus tied on 89.

### Cross the fit and the live gates

```sh
node fork/thread.cjs --policy answerOnly --fit-with build/DoE.amws build/fork-worker build/Leo.amws build/dialogue.jsonl facts.jsonl 7 "What is the capital of Albania?" "What timezone is it in?" "What is its currency?"
```

Supply a fact stream containing the records to query. The example borrows the VOTE gates of DoE during the temporary fit. Leo supplies the live gates and both dialogue banks. [Routes](routes.cjs) exposes `measure(model, provider, routes, policy)` for arrays of `[question, {id,text}]` turns, and `crossGates(models, examples, policy)` for fixed `{q, history, records, reference}` cases. History holds pairs of observed strings. Reference IDs and texts go to the scorer only.

| Fit gates | Live Leo | Live Janus | Live DoE |
| --- | ---: | ---: | ---: |
| Leo | 41 | 89 | 41 |
| Janus | 40 | 44 | 112 |
| DoE | 135 | 118 | 137 |

The table counts whole routes with the answer mask. In a separate replay we held each successful capital answer and all eight second-turn hits fixed. DoE fit with Leo gates chose **139/139 cities**. Its 135 complete live routes lost Serbia on the opening turn and Guinea, Sudan and Samoa on the currency turn. With uniform live gates every fit scored 41/139 cities.

We then rewrote each city record and its reference after retrieval. We kept IDs fixed and reversed candidate order in every control. The original records use city, timezone and coordinates in three sentences.

| Second-turn wording | DoE fit, Leo gates | DoE fit, DoE gates |
| --- | ---: | ---: |
| Reverse order only | 139 | 137 |
| Timezone sentence first | 41 | 139 |
| In COUNTRY you can find CITY. The local timezone is ZONE. Coordinates: COORDS. | 113 | 138 |
| CITY in COUNTRY uses timezone ZONE. | 41 | 49 |

Reversing order preserved the entire four-by-four grid including uniform gates. Reordering sentences alone cost the crossed pair 98 cities. The matched DoE panel lost 88 on the compact wording. In the original wording, 18 of its 137 correct choices led by less than 0.01 in raw score. This sensitivity makes the role mask an explicit option.

The [public transfer test](routes.cjs) has 16 two-turn cases across four verbs, two directions and two placements of the subject. Reversing record order is a second check on each case. All learned panels, uniform gates and both role-aware hand controls complete all 16. Equal overlap and current keys alone complete zero. The included tests use a refit of the public dialogue. The archived private panels and database stay outside this repository.
