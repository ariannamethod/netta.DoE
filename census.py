"""Run the pinned plain, live and shuffled controls and compare restarts."""
from pathlib import Path
import tempfile

from speech import ROOT, WORLD, Withheld, check, first_sentence, grow

SEEDS = '7,19,42,101,271'


def main():
    base = Path(tempfile.mkdtemp(prefix='census-', dir=ROOT / 'build'))
    print(f'Raw reports and traces: {base}', flush=True)
    world = WORLD.read_bytes()
    snapshot = base / 'world.txt'
    snapshot.write_bytes(world)
    failures = []
    for mode in ('none', 'live', 'shuffled'):
        run, repeat = base / mode, base / (mode + '-restart')
        for out in (run, repeat):
            out.mkdir()
            grow(snapshot, out, SEEDS, mode)
        for seed in SEEDS.split(','):
            for name in (f'speech_{seed}.bin', f'trace_{seed}.tsv'):
                if (run / name).read_bytes() != (repeat / name).read_bytes():
                    raise RuntimeError(f'{mode} {name} changed on restart')
        try:
            check(snapshot, run, SEEDS, mode)
        except Withheld as exc:
            failures.append(mode)
            print(mode, exc)
            continue
        for seed in SEEDS.split(','):
            try:
                first_sentence((run / f'speech_{seed}.bin').read_bytes(), world)
                status = 'admitted'
            except Withheld as exc:
                status = f'withheld ({exc})'
            print(mode, seed, status, flush=True)
    if failures:
        raise SystemExit(f'Reader failure in {failures}')


if __name__ == '__main__':
    main()
