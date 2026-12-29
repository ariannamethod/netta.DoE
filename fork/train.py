"""Train only the four FORK experts using netta.DoE's compiled NoTorch bindings."""
from pathlib import Path
from collections import Counter
from array import array
import hashlib,json,math,random,struct,sys,os,subprocess,tempfile
from panels import panels
from build import build
root=Path(__file__).resolve().parent
def sha(x):return hashlib.sha256(x).digest()
def combine(b,v):
    if len(v)!=7504 or b[:6]!=b'AMWF\x01\x00':
        raise ValueError('Unexpected base or FORK size')
    return struct.pack('<4sHHII',b'AMWF',2,8,len(b)+len(v)+80,len(b))+sha(b+v)+sha(b)+b+v
def fit(src,path,out,cap,base):
    sys.path.insert(0,str(root.parent))
    from model import native as nt
    if sys.byteorder!='little':raise RuntimeError('Little endian required')
    data=path.read_bytes()
    train=[];test=[];counts=[Counter(),Counter(),Counter()]
    ids=[set(),set(),set()]
    for split,i,level,k,*features in struct.iter_unpack('<4I96f',data):
        if not (k>=4 and split in (1,2) and level in (2,3,4)):
            raise ValueError('Invalid continuation panel')
        ids[split].add(i);counts[split][level]+=1
        (train if split==1 else test).append(array('f',features))
    if ids[1]&ids[2] or not train or not test:
        raise ValueError('Need disjoint, nonempty training and evaluation rows')
    def baseline(groups):
        wins=0
        for g in groups:
            f=g[::24];wins+=float(f[0]==max(f))/f.count(max(f))
        return wins/len(groups)
    rng=random.Random(101)
    if len(train)>cap:train=rng.sample(train,cap)
    center=[];sd=[]
    for r in range(24):
        col=[v for group in train for v in group[r::24]]
        mu=math.fsum(col)/len(col)
        center.append(mu);sd.append(max(.05, math.sqrt(math.fsum((v-mu)**2 for v in col)/len(col))))
    # Order takes exactly {2,3,4}. A rare three-unit context should
    # be one step from the midpoint even for a small support corpus.
    scale=os.environ.get('FORK_SCALE','order')
    if scale=='order':
        center[2]=3.;sd[2]=1.
    elif scale!='sample':raise ValueError('Use order or sample')
    norm=struct.pack('<48f',*center,*sd)
    st=struct.unpack('<48f',norm)
    def convert(groups):return [array('f',((x-st[i%24])/st[24+i%24] for i,x in enumerate(g))) for g in groups]
    tr,te=convert(train),convert(test)
    par=nt.initialize(103)
    receipt={'scaling':scale,'native':'NoTorch','loss':'four-way cross-entropy','optimizer':'nt_tape_adam_step',
     'train_groups':len(tr),'test_groups':len(te),'split':dict(Counter(path.with_suffix('.split').read_bytes())),
     'eligible_train_by_level':counts[1],'test_by_level':counts[2],'labelled_rows':[len(x) for x in ids[1:]],
     'frequency_tie_fraction':baseline(test),'panel_sha':sha(data).hex(),'before':nt.measure(par,te)}
    print(src.stem,len(tr),len(te),receipt['frequency_tie_fraction'],flush=True)
    receipt['losses']=nt.fit(par,[tr],seed=107,batch=96,rate=.004,epochs=10)
    receipt['after']=nt.measure(par,te)
    receipt['levels']={}
    for level in [2,3,4]:
        ix=[i for i,r in enumerate(test) if r[2]==level]
        if ix:receipt['levels'][level]={'frequency':baseline([test[i] for i in ix]),'vote':nt.measure(par,[te[i] for i in ix])}
    b=base
    if src.read_bytes()!=b:
        raise ValueError('Base checkpoint changed during training')
    v=norm+struct.pack('<1828f',*par)
    checkpoint=combine(b,v)
    if not all(math.isfinite(x) for x in (*st,*par)):
        raise ValueError('Nonfinite FORK parameter')
    receipt.update(base_sha256=sha(b).hex(),fork_sha256=sha(v).hex(),sha256=sha(checkpoint).hex(),size=len(checkpoint),params=3656)
    if out.exists() or out.with_suffix('.json').exists():raise FileExistsError(out)
    with out.open('xb') as f:
        f.write(checkpoint)
    with out.with_suffix('.json').open('x') as f:
        f.write(json.dumps(receipt,indent=2)+'\n')
    print(src.stem,receipt['after']['win_all'],len(te),receipt['losses'][0],receipt['losses'][-1],flush=True)
if __name__=='__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('src', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--cap', type=int, default=16000)
    args = parser.parse_args()
    if args.cap < 1:
        parser.error('Positive training budget required')
    base = args.src.read_bytes()
    if base[:6] != b'AMWF\x01\x00':
        parser.error('Training needs a v1 checkpoint')
    if args.out.suffix != '.amwf':
        parser.error('Use an .amwf output path')
    if args.out.exists() or args.out.with_suffix('.json').exists():
        parser.error('Choose a fresh destination for both checkpoint and receipt')
    with tempfile.TemporaryDirectory() as d:
        d=Path(d)
        build(d/'panels',training=True)
        subprocess.run(['node',str(root/'codec.cjs'),str(args.src),str(d/'tape.jsonl')],check=True)
        panels(d/'tape.jsonl',d/'panels',d/'train.panels')
        fit(args.src,d/'train.panels',args.out,args.cap,base)
