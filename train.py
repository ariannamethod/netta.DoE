"""Fit both four-expert checkpoints from the original Leo dialogue pairs."""
import argparse
import hashlib
import json
import math
import os
import re
import tempfile
from pathlib import Path

os.environ['OPENBLAS_NUM_THREADS'] = '1'
import numpy as np

import pack
from model import substrate as S

ROOT = Path(__file__).resolve().parent
CORPUS_HASH = 'f7f9450676ac327837491a384b7affe14beff07b2a4c63f8295e91b2dc8e2deb'


def heldout(q):
    return int(hashlib.sha256(' '.join(S.words(q)).encode()).hexdigest()[:8],16)%5==0

def contrasts(pairs):
    # One similar-topic negative, one intact prefix and one spurious continuation.
    ix=S.index(pairs)
    qlist=[' '.join(S.words(q)) for q,a in pairs]
    tokens=[S.terms(q) for q,a in pairs]
    result=[]; meta=[]
    for i,(q,a) in enumerate(pairs):
        choices={j for k in tokens[i] if len(k)>2 for j in ix[k] if qlist[j]!=qlist[i] and a!=pairs[j][1]}
        if not choices:continue
        j=min(choices,key=lambda j:(-S.overlap(tokens[i],tokens[j]),j))
        other=pairs[j][1]
        t=re.split(r'(?<=[.!?])\s+',a.strip())
        if len(t)<2:continue
        tail=re.split(r'(?<=[.!?])\s+',other.strip())[-1]
        if tail in a:continue
        options=[a,other,' '.join(t[:max(1,len(t)//2)]),a+' '+tail]
        meta.append(len(a.split()))
        result.append([S.features(q,z) for z in options])
    return np.asarray(result,dtype='f'),np.array(meta)


def initialize(seed=7):
    rng = np.random.default_rng(seed)
    def normal(shape, scale):
        return (rng.standard_normal(shape) * scale).astype('f')
    return [normal((24, 64), .18), np.zeros((4, 16), 'f'),
            normal((4, 16), .15), normal((4, 16), .04),
            normal((24, 4), .03), np.zeros(4, 'f')]


def fit(backend, params, panels, seed, batch, rate, epochs=14):
    """Reset Adam moments at each stage. The backend supplies the loss and VJP."""
    p = [v.copy() for v in params]
    m = [np.zeros_like(t) for t in p]
    v = [t.copy() for t in m]
    rng = np.random.default_rng(seed)
    step = 0
    losses = []
    for _ in range(epochs):
        batches = []
        for panel in panels:
            ids = np.array_split(rng.permutation(len(panel)), math.ceil(len(panel)/batch))
            batches.extend(panel[k] for k in ids)
        order = rng.permutation(len(batches)) if len(panels) > 1 else range(len(batches))
        total, count = 0., 0
        for index in order:
            x = batches[index]
            loss, gradient = backend.loss_gradient(p, x)
            total += loss * len(x)
            count += len(x)
            step += 1
            for i, d in enumerate(gradient):
                m[i] = .9*m[i] + .1*d
                v[i] = .999*v[i] + .001*d*d
                p[i] -= rate*(m[i]/(1-.9**step))/(np.sqrt(v[i]/(1-.999**step))+1e-7)
        losses.append(total/count)
    return p, losses


def measure(backend, params, x):
    rows = backend.score(params, x.reshape(-1, 24))
    scores = rows[:, 0].reshape(x.shape[:2])
    wins = scores[:, :1] > scores[:, 1:]
    return dict(groups=len(x), win_all=int(wins.all(1).sum()),
                comparisons=wins.sum(0).tolist(), gate_mean=rows[:, 1:5].mean(0).tolist())


def prepare(path, dest):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != CORPUS_HASH:
        raise ValueError('Leo dialogue revision mismatch. See MODEL_CARD.md for the input hash.')
    pairs = []
    for line in raw.decode('utf8').splitlines():
        msgs = json.loads(line)['messages']
        if [m['role'] for m in msgs] != ['user', 'assistant']:
            raise ValueError('Unexpected role order')
        pairs.append(tuple(m['content'] for m in msgs))
    previous = Path.cwd()
    try:
        (dest / 'model').mkdir()
        os.chdir(dest / 'model')
        S.pack(pairs)
        if S.unpack()[0] != pairs:
            raise ValueError('BPE round trip failed')
    finally:
        os.chdir(previous)
    return pairs


def run(path, dest, backend):
    pairs = prepare(path, dest)
    train = [pair for pair in pairs if not heldout(pair[0])]
    test = [pair for pair in pairs if heldout(pair[0])]
    panel = S.panel(train, 845)
    mu = panel.mean(axis=(0, 1))
    sd = panel.std(axis=(0, 1)).clip(.05)
    original = (panel-mu)/sd
    extra = (contrasts(train)[0]-mu)/sd
    tests = [(S.panel(test, 846)-mu)/sd, (contrasts(test)[0]-mu)/sd]
    report = dict(backend=backend.__name__, pairs=len(pairs), epochs_per_stage=14,
                  numpy=np.__version__, train_groups=[len(original), len(extra)])
    # Stage one continues the same generator after initialization.
    # Stage two starts a fresh permutation stream.
    first = np.random.default_rng(7)
    params = initialize(first)
    for name, panels, seed, batch, rate in [
        ('0001', [original], first, 96, .007),
        ('0002', [original, extra], 17, 80, .002),
    ]:
        params, losses = fit(backend, params, panels, seed, batch, rate)
        votes = b''.join(a.astype('<f4').tobytes() for a in [mu, sd] + params)
        data = pack.build(dest, votes)
        (dest / (name+'.amwf')).write_bytes(data)
        evaluations = [measure(backend, params, x) for x in tests]
        report[name] = dict(sha256=hashlib.sha256(data).hexdigest(), losses=losses,
                            original=evaluations[0], contrasts=evaluations[1])
        print(name, report[name]['sha256'], [t['win_all'] for t in evaluations], flush=True)
    (dest / 'training.json').write_bytes(S.js(report))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path)
    parser.add_argument('--reference', action='store_true', help='use the historical NumPy path')
    args = parser.parse_args()
    if not args.corpus.is_file():
        parser.error('supply leo_train.jsonl')
    if args.reference:
        from model import reference as backend
    else:
        from model import notorch as backend
    (ROOT / 'build').mkdir(exist_ok=True)
    dest = Path(tempfile.mkdtemp(prefix=backend.__name__.split('.')[-1]+'-', dir=ROOT/'build'))
    print('Output', dest, flush=True)
    run(args.corpus, dest, backend)
