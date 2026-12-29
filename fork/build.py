# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
from hashlib import sha256
import os, subprocess, sys, tempfile
root=Path(__file__).resolve().parent
revision = '49b75c7ec781a2d61eea8053f31ce7c94841c661'
def source():
    return Path(os.environ.get('LEO_SRC', root.parent/'build'/('leo2-'+revision[:7]+'.c')))

def verify(raw):
    if sha256(raw).hexdigest() != '54630b2b84a706d2a8ab451d816a4bdf036b1417d14ab7f65f504055dd638b32':
        raise ValueError('leo.c revision mismatch')

def fetch():
    from urllib.request import urlopen
    path = source()
    if path.exists() or 'LEO_SRC' in os.environ:
        return verify(path.read_bytes())
    with urlopen(f'https://raw.githubusercontent.com/ariannamethod/leo2/{revision}/leo.c', timeout=45) as r:
        raw = r.read(400000)
    verify(raw)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as f:
        f.write(raw)

def build(out,training=False,native=None):
    if sys.byteorder != 'little':
        raise RuntimeError('Little endian required')
    raw = source().read_bytes()
    verify(raw)
    src=raw.decode()
    def patch(where,txt):
        nonlocal src
        if src.count(where)!=1:raise ValueError(where)
        src=src.replace(where,txt)
    mark='static uint32_t step(const uint32_t *em,'
    patch(mark,'#include "fork.h"\n'+mark)
    if training:
        patch('static void grow(void) {','static unsigned char fork_part[MAX_ROWS+1];\nstatic void grow(void) {')
        mark='        /* Only the response voice contributes speech transitions. */'
        patch(mark,'        if (fork_part[train[i].source]) continue;\n'+mark)
        patch('    grow();\n    prepare();','    fork_read_split(); grow(); rng_state=20261229; fork_panels(); return 0;\n    prepare();')
    else:
        mark='    double r = rng_double() * sum;'
        patch(mark,'    double draw=rng_double();\n    if (nc>1 && fork_enable) sum=fork_change(em,n,level,nc,mass,sum,draw);\n    double r=draw*sum;')
        patch('            hear(line, control, 1, trace ? turn : 0);','''            if(line[0]!='4'&&line[0]!='8')die("expected mode");
            fork_enable=line[0]=='8'; memmove(line,line+1,strlen(line));
            fork_setup(line,turn);\n            hear(line, control, 0, trace ? turn : 0);''')
        patch("speak(&t, seed++, trace ? turn : 0, control, NULL,NULL);","speak(&t, seed, trace ? turn : 0, control, NULL,NULL); if (fork_enable) seed++;")
        mark='            if (exact && t.reward > best_intact && k+3 < rounds && !no_confluence &&'
        patch(mark,'            answer_vote(&t.reward, t.text, trace_row, k+1);\n'+mark)
        # Leo already records a challenger and settles it after the last play.
        # Let only the focused record contest the copy penalty in quote mode.
        patch('if (exact && restore_price && (!rival_attempt',
              'if (exact && (restore_price || fork_quote(t.text)) && (!rival_attempt')
        patch('&& restores_run(incumbent,intact);',
              '&& (fork_quote(intact->text) || restores_run(incumbent,intact));')
        patch('            puts(t.text);','            fork_report(turn); printf("reply %zu %s\\n",turn,t.text);')
    options=['-DFORK_TRAIN'] if training else []
    if native: options+=['-DFORK_NATIVE',str(Path(native).resolve())]
    with tempfile.TemporaryDirectory() as d:
        srcpath = Path(d)/'worker.c'
        srcpath.write_text(src)
        subprocess.run([os.environ.get('CC','cc'),'-std=c11','-O2','-I',str(root),str(srcpath),*options,'-lm','-o',str(out)],check=True)
if __name__=='__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('out', type=Path, nargs='?')
    parser.add_argument('--fetch', action='store_true')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--training', action='store_true')
    mode.add_argument('--native', type=Path)
    args = parser.parse_args()
    if args.fetch:
        fetch()
    if args.out:
        build(args.out, args.training, args.native)
    elif not args.fetch:
        parser.error('Specify an output path or --fetch')
