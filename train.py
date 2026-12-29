"""Train both AMWF stages through NoTorch with the Python standard library."""
import argparse
import hashlib
import math
from pathlib import Path
import random
import struct
import tempfile

import pack
from model import substrate as S
from model.dialogue import CORPUS_HASH, contrast_rows, heldout, prepare


def panel(pairs, seed):
    if len(pairs) < 2:
        raise ValueError('Need two or more examples on both sides of the split')
    return S.raw_panel(pairs, random.Random(seed).randrange)


def run(path, dest, expected):
    from model import native as nt
    pairs = prepare(path, dest, expected)
    train = [row for row in pairs if not heldout(row[0])]
    test = [row for row in pairs if heldout(row[0])]
    original = panel(train, 845)
    if not original:
        raise ValueError('Need training answers of at least 14 words')
    rows = [row for group in original for row in group]
    mu, sd = [], []
    for col in zip(*rows):
        m = math.fsum(col)/len(rows)
        mu.append(m)
        sd.append(max(.05, math.sqrt(math.fsum((x-m)**2 for x in col)/len(rows))))
    norm = struct.pack('<48f', *mu, *sd)
    stats = struct.unpack('<48f', norm)
    def normalized(groups):
        if not groups:
            raise ValueError('Need original and contrast groups on both sides of the split')
        return list(nt.normalize(groups, stats[:24], stats[24:]))
    original = normalized(original)
    del rows
    extra = normalized(contrast_rows(train)[0])
    tests = [normalized(panel(test, 846)), normalized(contrast_rows(test)[0])]
    report = dict(corpus_sha256=expected, backend='NoTorch', optimizer='nt_tape_adam_step',
                  pairs=len(pairs), epochs_per_stage=14, train_groups=[len(original), len(extra)])
    params = nt.initialize()
    for name, panels, seed, batch, rate in [
        ('0001', [original], 7, 96, .007),
        ('0002', [original, extra], 17, 80, .002),
    ]:
        losses = nt.fit(params, panels, seed, batch, rate)
        data = pack.build(dest, norm + struct.pack('<1828f', *params))
        (dest / (name+'.amwf')).write_bytes(data)
        a, b = [nt.measure(params, groups) for groups in tests]
        report[name] = dict(sha256=hashlib.sha256(data).hexdigest(), losses=losses,
                            original=a, contrasts=b)
        print(name, report[name]['sha256'], a['win_all'], b['win_all'], flush=True)
    (dest / 'training.json').write_bytes(S.js(report))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path)
    parser.add_argument('--sha256', default=CORPUS_HASH)
    compat = parser.add_mutually_exclusive_group()
    compat.add_argument('--reference', action='store_true', help='original NumPy implementation')
    compat.add_argument('--numpy', action='store_true', help='NoTorch kernels with historical NumPy Adam')
    args = parser.parse_args()
    if not args.corpus.is_file():
        parser.error('supply a QA JSONL file')
    build = Path(__file__).resolve().parent/'build'
    build.mkdir(exist_ok=True)
    prefix = 'reference' if args.reference else 'notorch' if args.numpy else 'native'
    dest = Path(tempfile.mkdtemp(prefix=prefix+'-', dir=build))
    print('Output', dest, flush=True)
    if args.reference or args.numpy:
        from model import compat
        if args.reference:
            from model import reference as backend
        else:
            from model import notorch as backend
        compat.run(args.corpus, dest, backend, args.sha256)
    else:
        run(args.corpus, dest, args.sha256)
