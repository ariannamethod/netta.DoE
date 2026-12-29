"""Read two common QA JSONL shapes without rewriting the conversation."""
import json
import hashlib
import os
from pathlib import Path
import re

from . import substrate as S


def read_pairs(raw):
    pairs = []
    for i, line in enumerate(raw.decode('utf-8-sig').splitlines(), 1):
        row = json.loads(line)
        messages = row.get('messages') if isinstance(row, dict) else row
        if (not isinstance(messages, list) or len(messages) != 2
                or not all(isinstance(m, dict) for m in messages)
                or [m.get('role') for m in messages] != ['user', 'assistant']):
            raise ValueError(f'Line {i} must hold one user and one assistant message')
        pair = tuple(m.get('content') for m in messages)
        if not all(isinstance(text, str) and text.strip() for text in pair):
            raise ValueError(f'Empty message at line {i}')
        pairs.append(pair)
    if not 1 <= len(pairs) <= 65535:
        raise ValueError('AMWF v1 takes 1..65535 pairs')
    return pairs


CORPUS_HASH = 'f7f9450676ac327837491a384b7affe14beff07b2a4c63f8295e91b2dc8e2deb'


def heldout(q):
    return int(hashlib.sha256(' '.join(S.words(q)).encode()).hexdigest()[:8],16)%5==0

def contrast_rows(pairs):
    # One similar-topic negative, one intact prefix and one spurious continuation.
    ix=S.index(pairs)
    qlist=[' '.join(S.words(q)) for q,a in pairs]
    tokens=[S.terms(q) for q,a in pairs]
    result=[]; meta=[]
    for i,(q,a) in enumerate(pairs):
        choices={j for k in tokens[i] if len(k)>2 for j in ix[k] if qlist[j]!=qlist[i] and a!=pairs[j][1]}
        if not choices:continue
        j=min(choices,key=lambda j:(-S.overlap(tokens[i],tokens[j]),j))
        other=pairs[j][1]
        t=re.split(r'(?<=[.!?])\s+',a.strip())
        if len(t)<2:continue
        tail=re.split(r'(?<=[.!?])\s+',other.strip())[-1]
        if tail in a:continue
        options=[a,other,' '.join(t[:max(1,len(t)//2)]),a+' '+tail]
        meta.append(len(a.split()))
        result.append([S.features(q,z) for z in options])
    return result, meta


def prepare(path, dest, expected):
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != expected:
        raise ValueError('Corpus digest mismatch. Verify the source before supplying --sha256.')
    pairs = read_pairs(raw)
    previous = Path.cwd()
    try:
        (dest / 'model').mkdir()
        os.chdir(dest / 'model')
        S.pack(pairs)
        if S.unpack()[0] != pairs:
            raise ValueError('BPE round trip failed')
    finally:
        os.chdir(previous)
    return pairs
