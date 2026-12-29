"""Dialogue tables, byte BPE, 24 turn features and ranking panels."""
import collections, json, math, re, struct
from pathlib import Path

def put(name, data):
    p=Path(name)
    if p.exists():
        if p.read_bytes()!=data:
            raise ValueError('Refusing to overwrite '+name)
    else: p.write_bytes(data)

def js(obj):
    return (json.dumps(obj,ensure_ascii=False,indent=2,sort_keys=True)+'\n').encode()

# No merge crosses a word/punctuation piece, message or role boundary.
def pieces(s):
    return [m.encode() for m in re.findall(r" ?\w+| ?[^\w\s]+|\s",s)]

def vocab(pairs):
    freq=collections.Counter(p for pair in pairs for s in pair for p in pieces(s))
    tokens={k:tuple(k) for k in freq}
    merges=[]
    for rank in range(768):
        counts=collections.Counter()
        for k,t in tokens.items():
            if len(t)>1:
                for a,b in zip(t,t[1:]): counts[a,b]+=freq[k]
        if not counts: break
        pair=min(counts,key=lambda x:(-counts[x],x))
        if counts[pair]<3: break
        merges.append(pair)
        for k,t in tokens.items():
            if pair[0] not in t: continue
            out=[]; i=0
            while i<len(t):
                if t[i:i+2]==pair:
                    out.append(rank+256); i+=2
                else:
                    out.append(t[i]); i+=1
            tokens[k]=tuple(out)
    return merges,tokens

STOP=set("a an the why how what who which where when do is did does was to of it they that this you me are and or in can please about tell leo".split())
def terms(s):
    return set(re.findall('[a-z]+',s.lower()))-STOP

def index(pairs):
    postings=collections.defaultdict(list)
    for i,(q,a) in enumerate(pairs):
        for term in sorted(terms(q)): postings[term].append(i)
    return dict(postings)

def pack(pairs):
    merges,tok=vocab(pairs)
    put('merges.u16',b''.join(struct.pack('<HH',*m) for m in merges))
    data=bytearray(); rows=bytearray()
    for i,pair in enumerate(pairs):
        for role,s in enumerate(pair):
            seq=[v for p in pieces(s) for v in tok[p]]
            rows.extend(struct.pack('<IHBB',len(data),len(seq),role,0))
            data.extend(struct.pack('<%dH'%len(seq),*seq))
    put('roles.idx',rows); put('corpus.u16',data)
    pos=index(pairs); dt=bytearray(); keys=bytearray()
    for word,ids in sorted(pos.items()):
        key=word.encode()
        keys.extend(struct.pack('<IHH',len(dt),len(ids),len(key))+key)
        dt.extend(struct.pack('<%dH'%len(ids),*ids))
    put('queries.idx',keys); put('pairs.u16',dt)

def unpack():
    units=[bytes([i]) for i in range(256)]
    for x,y in struct.iter_unpack('<HH',Path('merges.u16').read_bytes()):
        units.append(units[x]+units[y])
    data=Path('corpus.u16').read_bytes()
    rows=[]
    end=0
    for at,n,role,pad in struct.iter_unpack('<IHBB',Path('roles.idx').read_bytes()):
        assert role==len(rows)%2 and not pad and at==end
        end=at+n*2
        rows.append(b''.join(units[i] for i in struct.unpack_from('<%dH'%n,data,at)).decode())
    assert end==len(data) and len(rows)%2==0
    pairs=list(zip(rows[::2],rows[1::2]))
    words=Path('queries.idx').read_bytes(); ids=Path('pairs.u16').read_bytes()
    off=0; pos={}
    while off<len(words):
        at,n,k=struct.unpack_from('<IHH',words,off); off+=8
        key=words[off:off+k].decode(); off+=k
        pos[key]=list(struct.unpack_from('<%dH'%n,ids,at))
    assert pos==index(pairs)
    return pairs,pos

# Training and the held-out test use raw text only. No pair IDs or generator scores.
def words(x): return re.findall("[a-z]+",x.lower())
def overlap(x,y):
    a,b=set(x),set(y)
    return len(a&b)/max(1,math.sqrt(len(a)*len(b)))

def features(q,a):
    v=words(a); n=len(v); mid=n//2
    t=terms(q); u=terms(a); stems={w[:4] for w in u}
    halves=[w for w in re.split(r'(?<=[.!?])\s+',a.strip()) if w]
    adjacent=[overlap(terms(b),terms(c)) for b,c in zip(halves,halves[1:])]
    lower=a.lower()
    tri=lambda x:set(zip(x,x[1:],x[2:])) if len(x)>2 else set()
    qt=set().union(*(tri(w) for w in t))
    at=set().union(*(tri(w) for w in u))
    f=[len(t&u)/max(len(t),1),overlap(t,u),overlap(t,v[:10]),
       overlap({w[:4] for w in t},stems),len(qt&at)/max(len(qt),1),
       overlap(words(q),v),overlap(v[:mid],v[mid:]),overlap(v[:8],v[-8:]),
       len(set(v))/max(1,n), math.log1p(n)/6,
       min(1,len(halves)/8),min(adjacent,default=0),
       sum(adjacent)/max(1,len(adjacent)),float(bool(re.search(r'[.!?]["”\x27)]?$',a))),
       float(a[:1].isupper()),float(lower.count('"')%2),
       float(lower.count('(')!=lower.count(')')),min(1,lower.count(',')/10),
       float(bool(v and v[-1] in STOP)),len(u)/max(n,1)]
    for k in (2,3,4,6):
        parts=list(zip(*(v[i:] for i in range(k))))
        f.append(1-len(set(parts))/max(1,len(parts)) if parts else 0.)
    return f

# Each row holds one authentic turn and four controls; no candidate position given.
LABELS=['off_topic','splice','loop','cut']
def panel(pairs,seed):
    import numpy as np
    return np.array(raw_panel(pairs, np.random.default_rng(seed).integers), dtype=np.float32)


def raw_panel(pairs, randint):
    out=[]
    for i,(q,a) in enumerate(pairs):
        w=a.split()
        if len(w)<14: continue
        other=pairs[(i+int(randint(1,len(pairs))))%len(pairs)][1]
        ow=other.split()
        j=int(randint(len(w)//3,2*len(w)//3+1))
        # Splice at a sentence boundary where available, otherwise within a sentence.
        s=re.split(r'(?<=[.!?])\s+',a.strip()); b=re.split(r'(?<=[.!?])\s+',other.strip())
        blend=(s[0]+' '+' '.join(b[1:]) if len(s)>1 and len(b)>1 else
               ' '.join(w[:j]+ow[len(ow)//2:]))
        length=int(randint(4,min(13,j)+1))
        loop=' '.join(w[:j]+w[j-length:j]+w[j:])
        cut=' '.join(w[:int(randint(len(w)//2,len(w)))])
        out.append([features(q,z) for z in [a,other,blend,loop,cut]])
    return out
