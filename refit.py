"""Run a short, local Chuck Loss Architect pass over an existing AMWF."""
import argparse
import math
import random
import hashlib
import json
from pathlib import Path
import struct
import subprocess
from zlib import crc32

from model import native as nt, substrate as S
from model.dialogue import heldout

ROOT = Path(__file__).resolve().parent


def unpack_model(payload):
    # Pass these exact bytes over stdin so the input file is read only once.
    result = subprocess.run(['node', str(ROOT/'runtime-data.js')], input=payload,
                            stdout=subprocess.PIPE, check=True)
    pairs = [tuple(json.loads(line)) for line in result.stdout.splitlines()]
    if struct.unpack_from('<4sII', payload, 32) != (b'VOTE', 128, 7504):
        raise ValueError('Expected the VOTE layout emitted by pack.py')
    values = struct.unpack_from('<1876f', payload, 128)
    if not all(map(math.isfinite, values)) or min(values[24:48]) <= 0:
        raise ValueError('Invalid normalization or weight')
    return pairs, values[:24], values[24:48], nt.PARAMS(*values[48:])


def refit(payload, steps=12, batch=32, rate=.0005):
    pairs, mu, sd, params = unpack_model(payload)
    train = [row for row in pairs if not heldout(row[0]) and len(row[1].split()) >= 14]
    test = [row for row in pairs if heldout(row[0]) and len(row[1].split()) >= 14]
    if len(train) < batch or len(test) < 2 or batch < 2:
        raise ValueError('Insufficient dialogue for a train and evaluation split')
    if not 1 <= steps <= 1024 or batch > 128:
        raise ValueError('Use 1..1024 steps and 2..128 examples per batch')
    def groups(rows, seed):
        raw = S.raw_panel(rows, random.Random(seed).randrange)
        return list(nt.normalize(raw, mu, sd))

    rng = random.Random(71)
    probe = groups(test[:256], 846)
    before = nt.measure(params, probe)
    with nt.tape(params, architect=True) as step:
        log = [step(groups(rng.sample(train, batch), 5000 + i), rate) for i in range(steps)]
    new = bytearray(payload)
    struct.pack_into('<1828f', new, 320, *params)
    struct.pack_into('<I', new, 44, crc32(new[128:7632]))
    struct.pack_into('<I', new, 28, crc32(new[32:128]))
    report = dict(optimizer='Chuck Loss Architect', rate=rate, batch=batch,
                  previous=hashlib.sha256(payload).hexdigest(),
                  sha256=hashlib.sha256(new).hexdigest(), steps=log,
                  before=before, after=nt.measure(params, probe))
    return new, report


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--steps', type=int, default=12)
    parser.add_argument('--batch', type=int, default=32)
    parser.add_argument('--rate', type=float, default=.0005)
    args = parser.parse_args()
    if args.out.exists():
        parser.error('Choose a fresh output path')
    new, report = refit(args.model.read_bytes(), args.steps, args.batch, args.rate)
    with args.out.open('xb') as f:
        f.write(new)
    print(json.dumps(report, indent=2))
