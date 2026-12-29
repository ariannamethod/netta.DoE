"""Reproduce the original training schedule with NumPy sampling and Adam."""
import hashlib
import math
import os

os.environ['OPENBLAS_NUM_THREADS'] = '1'
import numpy as np

import pack
from model import substrate as S
from model.dialogue import CORPUS_HASH, contrast_rows, heldout, prepare


def contrasts(pairs):
    result, meta = contrast_rows(pairs)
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


def run(path, dest, backend, expected=CORPUS_HASH):
    pairs = prepare(path, dest, expected)
    train = [pair for pair in pairs if not heldout(pair[0])]
    test = [pair for pair in pairs if heldout(pair[0])]
    panel = S.panel(train, 845)
    if len(panel) == 0:
        raise ValueError('Need training answers of at least 14 words')
    mu = panel.mean(axis=(0, 1))
    sd = panel.std(axis=(0, 1)).clip(.05)
    original = (panel-mu)/sd
    extra = contrasts(train)[0]
    original_test, extra_test = S.panel(test, 846), contrasts(test)[0]
    if min(len(extra), len(original_test), len(extra_test)) == 0:
        raise ValueError('Need qualifying original and contrast groups on both sides of the split')
    extra = (extra-mu)/sd
    tests = [(original_test-mu)/sd, (extra_test-mu)/sd]
    report = dict(corpus_sha256=expected, backend=backend.__name__, pairs=len(pairs), epochs_per_stage=14,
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
