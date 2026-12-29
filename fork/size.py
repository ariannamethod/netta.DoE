"""Measure paired winner changes for one tape, optionally refitting both networks."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))


def measure(checkpoint, spec, refit):
    prompts = (ROOT/'questions.txt').read_text(encoding='utf8').splitlines()*3
    worker = ROOT.parent/'build/fork-worker'
    args = ['node', ROOT/'eight.cjs', '--binary', worker, '--json']
    with tempfile.TemporaryDirectory() as folder:
        meta = None
        if refit:
            import train as trainer
            work = Path(folder)
            tape = work/'tape.jsonl'
            meta = json.loads(subprocess.check_output(
                ['node', ROOT/'sample.cjs', checkpoint, spec, tape]))
            trainer.run(tape, work, hashlib.sha256(tape.read_bytes()).hexdigest())
            checkpoint = work/'sample.amwf'
            subprocess.run([sys.executable, '-S', ROOT/'train.py', work/'0002.amwf',
                            checkpoint, '--cap', '8322'], check=True)
            meta['panels'] = json.loads(checkpoint.with_suffix('.json').read_bytes())['train_groups']
        elif spec:
            args += ['--sample', spec]
        run = json.loads(subprocess.check_output([*args, checkpoint, *prompts]))
    rows = run['rows']
    if len(rows) != 2*len(prompts):
        raise ValueError('Incomplete paired run')
    changes = outside = forks = 0
    for i, (a, b) in enumerate(zip(rows[::2], rows[1::2])):
        assert a['seed'] == b['seed'] == i+7 and a['q'] == b['q'] == prompts[i]
        changes += a['reply'] != b['reply']
        outside += bool(b['reply']) and all(p['text'] != b['reply'] for p in a['plays'])
        forks += b['fork']['forks']
    return dict(refit=refit, sample=meta or run.get('sample'), n=len(prompts),
                changes=changes, outside=outside, forks=forks)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkpoint', type=Path)
    parser.add_argument('--sample', help='PAIRS:DRAW or BYTESb:DRAW')
    parser.add_argument('--refit', action='store_true')
    options = parser.parse_args()
    if options.refit and not options.sample:
        parser.error('--refit needs a sampled tape')
    print(json.dumps(measure(options.checkpoint, options.sample, options.refit)))
