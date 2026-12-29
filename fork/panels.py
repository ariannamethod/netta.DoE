"""Assign duplicate-connected dialogues to one side of the continuation test."""
from collections import Counter
import hashlib
import json
import os
import re
import subprocess


def components(rows):
    # Joining on either side also catches A -> B, C -> B, C -> D chains.
    seen = {}
    parent = list(range(len(rows)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, row in enumerate(rows):
        for msg in row['messages']:
            text = msg['content']
            key = msg['role'], re.sub(r'\W+', ' ', text.casefold()).strip() or text
            j, k = find(seen.setdefault(key, i)), find(i)
            parent[max(j, k)] = min(j, k)

    return [rows[find(i)]['messages'][0]['content'] for i in range(len(rows))]


def parts(rows):
    def roll(question):
        val = int(hashlib.sha256(('fork-v1/'+question).encode()).hexdigest()[:8], 16) % 20
        return 0 if val < 11 else (1 if val < 17 else 2)

    return bytes(map(roll, components(rows)))


def panels(src, exe, dst):
    split = parts([json.loads(s) for s in src.read_text(encoding='utf8').split('\n') if s])
    path = dst.with_suffix('.split')
    path.write_bytes(split)
    print(src.stem, Counter(split), flush=True)
    env = dict(os.environ, SPLIT_PATH=str(path))
    env.pop('FORK_AUDIT', None)
    with dst.open('wb') as f:
        subprocess.run([str(exe.resolve()), str(src)], env=env, stdout=f, check=True)
