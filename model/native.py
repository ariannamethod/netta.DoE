"""AMWF extensions to NoTorch's Python binding. One CPU tape per stage."""
from contextlib import contextmanager
import ctypes as ct
import math
import os
from pathlib import Path
import random
import sys
from array import array

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(os.environ.get('NOTORCH_ROOT', ROOT/'deps/notorch'))/'python'))
from notorch import Notorch

nt = Notorch(str(ROOT/'build/libdoe.so'))
lib = nt.lib
F, I, P = ct.c_float, ct.c_int, ct.c_void_p
FP = ct.POINTER(F)
PARAMS = F * 1828
lib.nt_rng_normal_values.argtypes = [ct.POINTER(ct.c_uint64), I, FP]
lib.nt_rng_normal_values.restype = I
lib.doe_begin.argtypes, lib.doe_begin.restype = [FP, I], P
lib.doe_step.argtypes, lib.doe_step.restype = [P, FP, I, I, F, FP, FP], I
lib.doe_end.argtypes, lib.doe_end.restype = [P], None
lib.doe_score.argtypes, lib.doe_score.restype = [FP, FP, I, FP], I


def initialize(seed=7):
    state = ct.c_uint64(seed)
    values = []
    for size, scale in [(1536, .18), (64, 0), (64, .15), (64, .04), (96, .03), (4, 0)]:
        x = (F * size)()
        if scale and lib.nt_rng_normal_values(ct.byref(state), size, x):
            raise ArithmeticError('NoTorch initialization failed')
        values.extend(scale * f for f in x)
    return PARAMS(*values)


def normalize(groups, mu, sd):
    if len(mu) != 24 or len(sd) != 24 or any(s <= 0 for s in sd):
        raise ValueError('Expected 24 means and positive scales')
    for group in groups:
        if len(group) not in (4, 5) or any(len(row) != 24 for row in group):
            raise ValueError('Expected four or five rows of 24 features')
        yield array('f', ((x-m)/s for row in group for x, m, s in zip(row, mu, sd)))


def buffer(groups):
    k, remainder = divmod(len(groups[0]), 24)
    if k not in (4, 5) or remainder:
        raise ValueError('Invalid group width')
    data = array('f')
    for group in groups:
        if len(group) != k * 24:
            raise ValueError('Mixed group widths within a batch')
        data.extend(group)
    return k, (F * len(data)).from_buffer(data)


@contextmanager
def tape(params, *, architect=False):
    if not isinstance(params, PARAMS):
        raise ValueError('Expected 1828 parameters')
    handle = lib.doe_begin(params, architect)
    if not handle:
        raise RuntimeError('Cannot open a second NoTorch tape or allocate tensors')
    try:
        def step(groups, rate):
            if not handle or not (1 <= len(groups) <= 128 and 0 < rate <= .1):
                raise ValueError('Invalid tape, batch or learning rate')
            k, x = buffer(groups)
            receipt = (F * 4)()
            rc = lib.doe_step(handle, x, len(groups), k, rate, params, receipt)
            if rc:
                raise ArithmeticError(f'NoTorch update failed at stage {rc}')
            if not architect:
                return receipt[0]
            before, after, action, reward = receipt
            return dict(action={1: 'HOLD', 2: 'BRAKE', 3: 'PUSH'}[int(action)],
                        before=before, after=after, reward=reward)
        yield step
    finally:
        lib.doe_end(handle)
        handle = None


def fit(params, panels, seed, batch, rate, epochs=14):
    rng = random.Random(seed)
    losses = []
    with tape(params) as step:
        for _ in range(epochs):
            batches = []
            for groups in panels:
                shuffled = list(groups)
                rng.shuffle(shuffled)
                batches.extend(shuffled[i:i+batch] for i in range(0, len(groups), batch))
            if len(panels) > 1:
                rng.shuffle(batches)
            losses.append(math.fsum(step(b, rate)*len(b) for b in batches) /
                          sum(map(len, batches)))
    return losses


def measure(params, groups):
    if not groups or not isinstance(params, PARAMS):
        raise ValueError('Need groups and 1828 parameters')
    wins = 0
    comparisons = [0] * (len(groups[0])//24-1)
    gates = [0.] * 4
    for start in range(0, len(groups), 512):
        chunk = groups[start:start+512]
        k, x = buffer(chunk)
        rows = len(chunk)*k
        out = (F * (rows*9))()
        if k != len(comparisons)+1 or lib.doe_score(params, x, rows, out):
            raise ArithmeticError('NoTorch scoring failed')
        for i in range(0, rows*9, k*9):
            beats = [out[i] > out[i+j*9] for j in range(1, k)]
            wins += all(beats)
            for j, won in enumerate(beats):
                comparisons[j] += won
        for i in range(4):
            gates[i] += math.fsum(out[1+i::9])
    return dict(groups=len(groups), win_all=wins, comparisons=comparisons,
                gate_mean=[v/(len(groups)*k) for v in gates])
