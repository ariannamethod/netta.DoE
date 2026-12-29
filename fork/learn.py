"""Fit 4 x 8 temporary coefficients on preference differences with NoTorch."""
import ctypes as ct
import json
import math
import sys
from pathlib import Path

WIDTH = 32
F = ct.c_float
P = ct.POINTER(F)
I = ct.c_int
lib = ct.CDLL(str(Path(__file__).resolve().parents[1]/'build/libdoe.so'))
lib.nt_linear_values.argtypes = [P, P, P, I, I, P]
lib.nt_sgd_values.argtypes = [P, P, I, F, P]


def fit(rows):
    n = len(rows)
    if not 1 <= n <= 1024 or any(len(r) != WIDTH for r in rows):
        raise ValueError('Expected 1..1024 preference pairs of width 32')
    matrix = (F*(n*WIDTH))(*(x for r in rows for x in r))
    transposed = (F*(n*WIDTH))(*(x for col in zip(*rows) for x in col))
    z, error = (F*n)(), (F*n)()
    w, grad, new = (F*WIDTH)(), (F*WIDTH)(), (F*WIDTH)()
    for _ in range(32):
        if lib.nt_linear_values(matrix, (F*n)(), w, n, WIDTH, z):
            raise ArithmeticError('NoTorch forward failed')
        for i, score in enumerate(z):
            error[i] = -1/(n*(1+math.exp(score)))
        if lib.nt_linear_values(transposed, (F*WIDTH)(), error, WIDTH, n, grad):
            raise ArithmeticError('NoTorch gradient failed')
        if lib.nt_sgd_values(w, grad, WIDTH, 1.5, new):
            raise ArithmeticError('NoTorch update failed')
        w, new = new, w
    return list(w)


if __name__ == '__main__':
    print(json.dumps(fit(json.load(sys.stdin)), allow_nan=False))
