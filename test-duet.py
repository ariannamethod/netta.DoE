"""Compare the generated page with the NoTorch CLI on shared questions."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('left')
parser.add_argument('right')
args = parser.parse_args()
models = [args.left, args.right]
expected = json.loads(subprocess.check_output(['node', 'compare.js', *models, '--notorch']))
with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
    output = Path(folder)/'duet.html'
    subprocess.run(['node', 'duet.js', *models, output], check=True)
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),
                                 headless=True, args=['--no-sandbox'])
    page = browser.new_page(offline=True)
    requests, errors = [], []
    page.on('request', lambda r: requests.append(r.url))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(output.as_uri())
    page.locator('.reply').first.wait_for()
    for width, height in [(1190, 915), (820, 1000), (390, 844)]:
        page.set_viewport_size({'width': width, 'height': height})
        assert page.evaluate('document.body.scrollWidth<=window.innerWidth')
    for row in expected['rows']:
        page.locator('#all').select_option(value=row['question'])
        for mode in ('own', 'swapped'):
            page.locator('#own' if mode == 'own' else '#swap').click()
            for key, selector in [('reply', '.reply'), ('refs', '.refs')]:
                values = [s[mode][key] for s in row['sides']]
                texts = [' + '.join(v) if key == 'refs' else v or 'No matching passage.' for v in values]
                assert page.locator(selector).all_text_contents() == texts, (row['question'], mode, key)
            assert page.evaluate('document.body.scrollWidth<=window.innerWidth')
    assert not errors and requests == [output.as_uri()], (errors, requests)
    print('PASS', 4*len(expected['rows']), 'answers and sources in offline Chromium')
    browser.close()
