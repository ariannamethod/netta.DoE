from pathlib import Path
import base64,json
root=Path(__file__).resolve().parent
s=(root/'view.html').read_text()
for token,v in {'ENGINE':'\n'.join((root/k).read_text() for k in ['amwf.js','engine.js']),
                'PAYLOAD':json.dumps({i:base64.b64encode((root/f'000{i}.amwf').read_bytes()).decode() for i in '12'}),
                'FIELDNOTES':json.dumps((root/'Fieldnotes.txt').read_text()).replace('<','\\u003c'),
                'UI':(root/'ui.js').read_text()}.items():
    assert s.count(f'/*{token}*/')==1
    s=s.replace(f'/*{token}*/',v)
(root/'Islands-0.4.html').write_text(s)
