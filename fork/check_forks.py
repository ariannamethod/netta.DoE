"""Read the same natural continuations with one or more NoTorch FORK blocks."""
import argparse
from array import array
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

from panels import parts
from build import build

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from model import native as nt


def audit(worker, folder, checkpoint):
    tape = folder/'tape.jsonl'
    split = folder/'tape.split'
    subprocess.run(['node', str(ROOT/'codec.cjs'), str(checkpoint), str(tape)], check=True)
    split.write_bytes(parts([json.loads(line) for line in tape.read_text(encoding='utf8').split('\n') if line]))
    tape_bytes = subprocess.check_output(
        [str(worker), str(tape)],
        env=dict(os.environ, FORK_AUDIT='1', SPLIT_PATH=str(split)))
    spans, features = [], array('f')
    offset = 0
    while offset < len(tape_bytes):
        source, level, k, target = struct.unpack_from('<4I', tape_bytes, offset)
        offset += 16
        if not (2 <= k <= 65536 and target < k and level in (3, 4)):
            raise ValueError('Malformed audit panel')
        spans.append((source, level, k, target, len(features)//24))
        features.frombytes(tape_bytes[offset:offset+k*96])
        offset += k*96
    if offset != len(tape_bytes) or not spans:
        raise ValueError('Truncated or empty audit')
    return spans, features


def scores(bank, features, *, details=False):
    weights = struct.unpack('<1876f', bank)
    params = nt.PARAMS(*weights[48:])
    result = []
    for start in range(0, len(features), 24*512):
        batch = features[start:start+24*512]
        n = len(batch)//24
        x = (nt.F*len(batch))(*((v-weights[i%24])/weights[i%24+24]
                                 for i, v in enumerate(batch)))
        out = (nt.F*(9*n))()
        if nt.lib.doe_score(params, x, n, out):
            raise ValueError('NoTorch FORK')
        result.extend(out[:] if details else out[::9])
    return result


def metrics(spans, logits):
    wins, ties, cost = 0, 0, 0
    levels = {3: [0, 0], 4: [0, 0]}
    for _, level, k, target, i in spans:
        group = logits[i:i+k]
        best = max(group)
        tie = group.count(best)
        hit = int(group[target] == best)
        wins += hit*(tie == 1)
        ties += hit*(tie > 1)/tie
        levels[level][1] += 1
        levels[level][0] += hit/tie
        cost += best-group[target]+math.log(sum(math.exp(v-best) for v in group))
    return dict(acc=(wins+ties)/len(spans), wins=wins, mean_loss=cost/len(spans), levels=levels)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('models', type=Path, nargs='+')
    files = parser.parse_args().models
    if len({p.stem for p in files}) != len(files):
        parser.error('Give each checkpoint a distinct stem')
    banks, tests = {}, {}
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        worker = folder/'probe'
        build(worker, training=True)
        for index, path in enumerate(files):
            data = folder/str(index)
            data.mkdir()
            # codec checks both digests, the inner v1, scales and finite values.
            checkpoint = path.read_bytes()
            if checkpoint[:8] != b'AMWF\x02\x00\x08\x00':
                parser.error('Expected a v2 checkpoint')
            tests[path.stem] = audit(worker, data, path)
            banks[path.stem] = checkpoint[-7504:]
    results = {}
    for voice, (spans, features) in tests.items():
        frequency = [math.log(round(math.expm1(x))) for x in features[::24]]
        results[voice] = dict(count=len(spans), rows=len({s[0] for s in spans}),
                              frequency=metrics(spans, frequency), candidate_count=len(frequency),
                              chance=sum(1/s[2] for s in spans)/len(spans),
                              banks={k: metrics(spans, scores(b, features)) for k, b in banks.items()})
    print(json.dumps(results))


if __name__ == '__main__':
    main()
