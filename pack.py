"""Build AMWF v1 from the six immutable input tables. Python 3, standard library."""
from pathlib import Path
from struct import pack, iter_unpack
from zlib import crc32

def tape(data):
    buf=bytearray()
    acc=bits=0
    for (t,) in iter_unpack('<H', data):
        if t>=1024: raise ValueError('token outside 10 bits')
        acc |= t<<bits
        bits+=10
        while bits>=8:
            buf.append(acc&255)
            acc>>=8
            bits-=8
    if bits: buf.append(acc)
    return bytes(buf)

def build(root, votes):
    folder=root/'model'
    def get(name):
        return (folder/name).read_bytes()
    if len(get('merges.u16')) != 768*4:
        raise ValueError('AMWF v1 requires all 768 byte merges')
    rows=get('roles.idx')
    data=get('corpus.u16')
    # Compact row end offsets: two ordered rows per pair, human then Leo.
    ends=b''.join(pack('<I',at//2+n) for at,n,role,pad in iter_unpack('<IHBB',rows))
    sections=[
        (b'VOTE',votes), (b'MERG',get('merges.u16')),
        (b'ENDS',ends), (b'WORD',get('queries.idx')),
        (b'PAIR',get('pairs.u16')), (b'TAPE',tape(data))]
    out=bytearray(128)
    for i,(tag,d) in enumerate(sections):
        out+=bytes((-len(out))%4)
        out[32+16*i:48+16*i]=pack('<4sIII',tag,len(out),len(d),crc32(d))
        out+=d
    out[:32]=pack('<4sHHIIIHHHHI', b'AMWF',1,6,len(out),len(ends)//8,len(data)//2,1024,4,16,24,crc32(out[32:128]))
    return out
