"""Typed Python boundary for the four AMWF experts in native/experts.c."""
import ctypes as ct
from pathlib import Path

import numpy as np

SHAPES = ((24, 64), (4, 16), (4, 16), (4, 16), (24, 4), (4,))
SIZE = sum(int(np.prod(s)) for s in SHAPES)
lib = ct.CDLL(str(Path(__file__).resolve().parents[1] / 'build' / 'libdoe.so'))
array = np.ctypeslib.ndpointer(dtype=np.float32, flags=('C_CONTIGUOUS', 'ALIGNED'))
lib.doe_loss.argtypes = [array, array, ct.c_int, ct.c_int, array, array]
lib.doe_score.argtypes = [array, array, ct.c_int, array]
lib.doe_loss.restype = lib.doe_score.restype = ct.c_int


def flatten(params):
    if tuple(p.shape for p in params) != SHAPES:
        raise ValueError('Expected the six AMWF v1 parameter tensors')
    return np.concatenate([p.ravel() for p in params]).astype(np.float32, copy=False)


def score(params, x):
    if x.ndim != 2 or x.shape[1] != 24 or not 1 <= len(x) <= 65536:
        raise ValueError('Expected 1 to 65536 feature rows of width 24')
    out = np.empty((len(x), 9), dtype=np.float32)
    if lib.doe_score(flatten(params), np.require(x, np.float32, ['C', 'A']), len(x), out):
        raise ArithmeticError('Invalid NoTorch forward pass')
    return out


def loss_gradient(params, x):
    if (x.ndim != 3 or x.shape[1] not in (4, 5) or x.shape[2] != 24
            or not 1 <= len(x) <= 65536):
        raise ValueError('Expected groups of four or five feature rows')
    loss = np.empty(1, dtype=np.float32)
    grad = np.empty(SIZE, dtype=np.float32)
    if lib.doe_loss(flatten(params), np.require(x, np.float32, ['C', 'A']),
                    len(x), x.shape[1], loss, grad):
        raise ArithmeticError('Invalid NoTorch training step')
    chunks = np.split(grad, np.cumsum([p.size for p in params])[:-1])
    return float(loss[0]), [g.reshape(p.shape) for g, p in zip(chunks, params)]
