"""One utterance from NETTA Body 1. Only the first sentence can speak."""
import argparse
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unicodedata

ROOT = Path(__file__).resolve().parent
NETTA = ROOT / 'deps' / 'netta'
WORLD = NETTA / 'netta.txt'
BOOK = NETTA / 'speech_court' / 'court4_relations.tsv'
END = re.compile(rb'[.!?\r\n]')
LINE = 32


class Withheld(Exception):
    """No public speech for this draw."""


def words(text):
    normalized = unicodedata.normalize('NFKC', text).casefold()
    return ' '.join(re.findall(r'[^\W_]+', normalized))


def first_sentence(stream, world):
    """Check one fixed prefix. A rejected opening ends the turn."""
    end = END.search(stream)
    if end is None:
        raise Withheld('incomplete opening')
    sentence = stream[:end.end()].strip()
    key = words(sentence.decode('utf-8'))
    if not key:
        raise Withheld('empty opening')
    if sentence in world or key in words(world.decode('utf-8')):
        raise Withheld('opening found in the world')
    if any(sentence[i:i + LINE] in world for i in range(len(sentence) - LINE + 1)):
        raise Withheld('verbatim run of at least 32 bytes')
    return sentence


def grow(world_path, out, seeds, mode='none'):
    args = ['--corridor', '1', '--order', '4', '--seeds', seeds,
            '--citizens-mode', mode]
    if mode != 'none':
        args.extend(['--citizens', BOOK])
    subprocess.run([ROOT / 'build/mouth', world_path, '--out', out, *args],
                   check=True, stdout=subprocess.DEVNULL)


def check(world_path, out, seeds, mode='none'):
    # Reader reconstructs each byte and the A3 veto from the same snapshot.
    result = subprocess.run(
        [ROOT / 'build/reader', world_path, '--dir', out, '--report',
         out / 'reader.txt', '--seeds', seeds, '--corridor', '1',
         '--order', '4', '--citizens-mode', mode], stdout=subprocess.DEVNULL)
    if result.returncode == 2:
        raise Withheld('reader rejected the stream')
    result.check_returncode()


def speak(world, seed):
    with tempfile.TemporaryDirectory() as scratch:
        out = Path(scratch)
        snapshot = out / 'world.txt'
        snapshot.write_bytes(world)
        grow(snapshot, out, str(seed))
        check(snapshot, out, str(seed))
        return first_sentence((out / f'speech_{seed}.bin').read_bytes(), world)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--world', type=Path, default=WORLD)
    parser.add_argument('--seed', type=int, default=7)
    args = parser.parse_args()
    if not 0 <= args.seed < 2 ** 64:
        parser.error('seed must fit uint64')
    try:
        answer = speak(args.world.read_bytes(), args.seed)
    except Withheld as exc:
        print(f'WITHHELD: {exc}', file=sys.stderr)
        return 2
    except (OSError, UnicodeError, subprocess.CalledProcessError) as exc:
        print(f'ERROR: {exc}', file=sys.stderr)
        return 1
    sys.stdout.buffer.write(answer + b'\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
