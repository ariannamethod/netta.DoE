"""Optional UI test for developers. Uses Playwright and installed Chromium."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import json, shutil, tempfile, os
root=Path(__file__).resolve().parent
with sync_playwright() as pw,tempfile.TemporaryDirectory() as folder:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),headless=True,args=['--no-sandbox'])
    context=b.new_context(offline=True,accept_downloads=True,viewport={'width':1190,'height':920})
    page=context.new_page()
    errors=[];urls=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:urls.append(r.url))
    page.set_default_timeout(4200)
    page.goto((root/'Islands-0.4.html').as_uri())
    print('opened',errors,page.title(),flush=True)
    loc=page.locator
    def check(t):
        assert t in loc('.reply').last.inner_text(),(t,loc('.reply').last.inner_text())
    def send(q):
        n=loc('.turn').count()
        loc('#q').fill(q);loc('#q').press('Enter')
        loc('.turn').nth(n).wait_for()
    check('Out of them you grow a language.')
    check('spider')
    for w,h in [(1190,920),(820,1000),(390,844)]:
        page.set_viewport_size({'width':w,'height':h})
        assert page.evaluate("document.body.scrollWidth<=window.innerWidth")
        page.screenshot(path=str(Path(folder)/('isl'+str(w)+'.png')),full_page=True)
    loc('#sample').click();check('4.7')
    loc('#paste').click();note=loc('#notes');note.fill(note.input_value().replace('4.7','5.3'));loc('#apply').click();check('5.3')
    assert '4.7' not in loc('.reply').last.inner_text()
    send('How long does its battery last?');check('26 hours')
    send('What else?');check('Lake Eno')
    with page.expect_download() as dl:loc('#save').click()
    out=Path(folder)/'log.json';dl.value.save_as(out)
    saved=json.loads(out.read_text())
    assert (saved['modelName'],saved['variant'],saved['model'])==('netta.DoE','Leo','0002.amwf')
    turns=saved['dialogue']
    assert [t['replyForm'] for t in turns[1::2]]==['mixed','source-record','source-record']
    assert [t['options'] for t in turns[1::2]]==[2,1,1]
    assert [m['role'] for m in turns]==['user','assistant']*3
    loc('#off').click();send('What did Virello record during the earthquake?');check('нет близкого')
    loc('#txt').set_input_files(str(root/'Fieldnotes.txt'));page.get_by_text('Fieldnotes.txt',exact=True).first.wait_for();check('4.7')
    loc('#sample').click();page.get_by_role('button',name='Маяк').click();check('love at a distance')
    loc('#off').click();loc('#clear').click()
    loc('#model').select_option('1');check('spider')
    loc('#weight').set_input_files({'name':'Sample.amwf','mimeType':'application/octet-stream','buffer':(root/'0002.amwf').read_bytes()})
    expect(loc("#model")).to_have_value("custom")
    check('spider')
    expect(loc('#variant')).to_have_text('Sample')
    send('What is a kettle?')
    expect(loc('.turn').last.locator('summary').first).to_contain_text('Sample #1950')
    expect(loc('.turn').last).to_contain_text('Реплика целиком')
    loc('#weight').set_input_files({'name':'bad.amwf','mimeType':'application/octet-stream','buffer':b'broken'})
    loc('#notice').wait_for();assert 'не открыт' in loc('#notice').inner_text()
    expect(loc('#variant')).to_have_text('Sample')
    loc('#model').select_option('2')
    expect(loc('#variant')).to_have_text('Leo')
    expect(loc('.turn').last.locator('summary').first).to_contain_text('Leo #1950')
    send('Why does resonance matter?');check('Two notes')
    loc('#paste').click();note.fill('The meridian of Avendra is marked by a golden clock. <img src="/test" onerror="alert(1)">');loc('#apply').click()
    send('What marks the meridian of Avendra?');check('golden clock')
    assert not loc('img').count()
    assert not errors and len(urls)==1,(errors,urls)
    print('PASS: browser offline, sizes, local weights and failure recovery, uploads, paste, edit, switching, follow-ups, role export, BPE, text-only rendering, no subrequests')
    b.close()
