"""Compare a fresh NoTorch fit to the two released AMWF snapshots."""
import argparse
import hashlib
import json
import os
from pathlib import Path

from model.compat import S, contrasts, heldout, np
from model import notorch, reference

DIGESTS = {
    '0001': '651910487b4e108cb05633aa8df9df800bf5db6c626cf72cc5a473aa5e288529',
    '0002': '2d79193b65815b43b5616136a62c7018763b9c1afc1dd653ed67d90643cd71ea',
}


def tensors(data):
    if data[:4] != b'AMWF' or data[32:36] != b'VOTE':
        raise ValueError('Expected a packed AMWF v1 model')
    w = np.frombuffer(data[128:128+7504], dtype='<f4')
    shapes = ((24,), (24,), *notorch.SHAPES)
    parts = np.split(w, np.cumsum([np.prod(s) for s in shapes])[:-1])
    return [a.reshape(s) for a, s in zip(parts, shapes)]


def check(folder, snapshots):
    report = json.loads((folder/'training.json').read_text())
    # Native initialization, controls and Adam differ. Evaluate both files
    # on the same fixed reference rows. Only the hybrid run promises parity.
    native = report['backend'] == 'NoTorch'
    if not native and report['backend'] != 'model.notorch':
        raise ValueError('Provide a NoTorch run as the first argument')
    previous = Path.cwd()
    try:
        os.chdir(folder/'model')
        pairs = [pair for pair in S.unpack()[0] if heldout(pair[0])]
    finally:
        os.chdir(previous)
    panels = [S.panel(pairs, 846), contrasts(pairs)[0]]
    for name, digest in DIGESTS.items():
        a = (snapshots/(name+'.amwf')).read_bytes()
        b = (folder/(name+'.amwf')).read_bytes()
        if hashlib.sha256(a).hexdigest() != digest:
            raise ValueError(name+' reference hash mismatch')
        if hashlib.sha256(b).hexdigest() != report[name]['sha256']:
            raise ValueError(name+' fit hash mismatch')
        if a[7632:] != b[7632:] or (not native and a[128:320] != b[128:320]):
            raise ValueError('Corpus or normalization changed')
        mean, std, *ref = tensors(a)
        mu, sd, *params = tensors(b)
        delta = np.max(np.abs(notorch.flatten(ref)-notorch.flatten(params)))
        if not native and not delta < 1e-4:
            raise AssertionError(f'{name} max weight difference {delta}')
        for x in panels:
            z = ((x-mean)/std).reshape(-1, 24)
            def decisions(scores):
                y = scores[:, 0].reshape(x.shape[:2])
                return y[:, :1] > y[:, 1:]
            original = decisions(reference.score(ref, z))
            trained = decisions(notorch.score(params, ((x-mu)/sd).reshape(-1, 24)))
            changed = np.count_nonzero(trained != original)
            print(name, 'max weight delta', delta, 'groups', len(x), 'reference wins', original.all(1).sum(),
                  'strict wins', trained.all(1).sum(), 'changed comparisons', changed)
            if changed and not native:
                raise AssertionError('Check the changed ranking decisions')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run', type=Path)
    parser.add_argument('snapshots', type=Path, nargs='?', default=Path('.'))
    args = parser.parse_args()
    check(args.run, args.snapshots)
