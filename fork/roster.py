"""Compare all fifteen nonempty continuation rosters on duplicate-grouped folds."""
import argparse
import hashlib
import itertools
import json
import math
from pathlib import Path
from statistics import mean
import struct
import tempfile

from check_forks import audit, build, scores
from panels import components

MASKS = [''.join(c) for n in range(1, 5) for c in itertools.combinations('1234', n)]
FOLDS = 5


def masked(details, mask):
    """Mirror the C worker, including its final FP32 conversion."""
    if mask == '1234':
        return details[::9]
    picks = tuple(map(int, mask))
    result = []
    for i in range(0, len(details), 9):
        total = sum(details[i+e] for e in picks)
        if not total > 0:
            raise ValueError('Empty surviving gate')
        score = sum(details[i+e]*details[i+e+4] for e in picks)/total
        result.append(struct.unpack('<f', struct.pack('<f', score))[0])
    return result


def fold_for(question):
    key = hashlib.sha256(('roster-1/'+question).encode()).digest()
    return int.from_bytes(key[:4], 'little') % FOLDS


def measure(worker, folder, checkpoint):
    if checkpoint.read_bytes()[:8] != b'AMWF\x02\x00\x08\x00':
        raise ValueError('A v2 checkpoint is required')
    spans, features = audit(worker, folder, checkpoint)
    rows = [json.loads(s) for s in (folder/'tape.jsonl').read_text(encoding='utf8').split('\n') if s]
    folds = list(map(fold_for, components(rows)))
    details = scores(checkpoint.read_bytes()[-7504:], features, details=True)
    result = {}
    for mask in MASKS:
        logits = masked(details, mask)
        bins = [[0, 0.0, 0.0] for _ in range(FOLDS)]
        for source, _, k, target, offset in spans:
            bucket = bins[folds[source-1]]
            choices = logits[offset:offset+k]
            best = max(choices)
            bucket[0] += 1
            bucket[1] += (choices[target] == best)/choices.count(best)
            bucket[2] += best-choices[target]+math.log(sum(math.exp(s-best) for s in choices))
        if any(group[0] == 0 for group in bins):
            raise ValueError('Not enough active evaluation rows for five folds')
        result[mask] = bins
    return result


def stats(bins):
    n, hits, nll = map(sum, zip(*bins))
    return dict(n=n, accuracy=hits/n, loss=nll/n)


def compare(tables):
    # Each voice counts once, independent of its number of eligible positions.
    policies = ('5', '6', '7', '8', 'shared_mask', 'shared_count', 'individual')
    chosen = {voice: {p: [] for p in policies} for voice in tables}
    for fold in range(FOLDS):
        dev = {v: {m: stats(t[m][:fold]+t[m][fold+1:]) for m in MASKS}
               for v, t in tables.items()}

        def key(rosters):
            records = [dev[v][mask] for v, mask in rosters.items()]
            return (-mean(r['accuracy'] for r in records), mean(r['loss'] for r in records),
                    -sum(map(len, rosters.values())), tuple(rosters.values()))

        same = min(({v: m for v in tables} for m in MASKS), key=key)
        by_count = {}
        for n in range(1, 5):
            masks = [m for m in MASKS if len(m) == n]
            by_count[str(4+n)] = {v: min(masks, key=lambda m: key({v:m})) for v in tables}
        by_count['shared_count'] = min(by_count.values(), key=key)
        by_count['shared_mask'] = same
        by_count['individual'] = {v: min(MASKS, key=lambda m: key({v:m})) for v in tables}
        for v in tables:
            for policy, masks in by_count.items():
                chosen[v][policy].append(masks[v])

    report = {}
    for v, table in tables.items():
        report[v] = {p: dict(masks=masks, **stats([table[m][f] for f, m in enumerate(masks)]))
                     for p, masks in chosen[v].items()}
    aggregate = {p: mean(report[v][p]['accuracy'] for v in tables) for p in policies}
    return dict(voices=report, macro_accuracy=aggregate, by_fold=tables)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('models', type=Path, nargs='+')
    files = parser.parse_args().models
    if len(set(p.stem for p in files)) != len(files):
        parser.error('Give the checkpoints distinct file stems')
    tables = {}
    with tempfile.TemporaryDirectory() as tmp:
        worker = Path(tmp)/'audit'
        build(worker, training=True)
        for i, model in enumerate(files):
            folder = Path(tmp)/str(i)
            folder.mkdir()
            tables[model.stem] = measure(worker, folder, model)
    print(json.dumps(compare(tables)))
