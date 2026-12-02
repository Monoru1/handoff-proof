"""Integration with real Chromium, including model inference and mobile layout."""
from pathlib import Path
import os, re, sys, json, math
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parent.parent
url=os.environ.get('TEST_URL','http://127.0.0.1:8791')
mode=os.environ.get('MODE','semantic')
proxy=os.environ.get('BROWSER_PROXY')
with sync_playwright() as pw:
 options={'executable_path':os.environ.get('CHROMIUM'),'args':['--no-sandbox','--ignore-certificate-errors']}
 if proxy: options['proxy']={'server':proxy,'bypass':'localhost,127.0.0.1'}
 browser=pw.chromium.launch(**options)
 desktop=browser.new_context(viewport={'width':1365,'height':1000},accept_downloads=True)
 p=desktop.new_page()
 p.on('console',lambda m: print('console:',m.type,m.text,flush=True) if m.type in ('error','warning') else None)
 p.on('requestfailed',lambda r:print('requestfailed:',r.url.split('?')[0],r.failure,flush=True))
 p.on('response', lambda r:print('asset:',r.status,r.url.split('?')[0],flush=True) if 'http://127.0.0.1' not in r.url else None)
 p.goto(url)
 expect(p.get_by_role('heading',name=re.compile('Evidence before'))).to_be_visible()
 if mode=='semantic': p.screenshot(path=root/'screenshots/01-workbench.png')
 if mode=='fallback':
  desktop.route('https://cdn.jsdelivr.net/**',lambda route:route.abort())
 if mode in ('semantic','fallback'):
  p.get_by_role('button',name=re.compile('Run semantic review')).click()
  expect(p.locator('#mode')).to_contain_text('Semantic · MiniLM' if mode=='semantic' else 'Keyword fallback · model unavailable',timeout=115000)
 else:
  p.get_by_role('button',name='Use keyword rules').click()
  expect(p.locator('#mode')).to_contain_text('no semantic model used')
 expect(p.locator('#verdict')).to_have_text('PENDING')
 values=['restore-check','service-check','service-check','rollback-readiness']
 for i,value in enumerate(values,1):
  sel=p.get_by_role('combobox',name=f'Assign N-{i:02}')
  if mode=='semantic':
   expect(sel).to_have_value(value)
  else:
   if sel.input_value()!=value: sel.select_option(value)
  p.get_by_role('checkbox',name=f'Use N-{i:02} as evidence').check()
 expect(p.locator('#verdict')).to_have_text('NO-GO')
 expect(p.get_by_text('Conflicting PASS and FAIL reports',exact=False)).to_be_visible()
 expect(p.locator('#findings').get_by_role('link',name='N-02')).to_be_visible()
 expect(p.get_by_role('button',name='Download reviewed report')).to_be_disabled()
 if mode=='semantic': p.screenshot(path=root/'screenshots/02-cited-review.png')
 p.locator('#approve').check()
 with p.expect_download() as downloaded:
  p.get_by_role('button',name='Download reviewed report').click()
 export=Path(downloaded.value.path()).read_text()
 assert 'NO-GO' in export and 'N-02, N-03' in export and 'N-04' in export
 p.locator('#notes').fill('Different notes for a new handoff.')
 expect(p.get_by_role('button',name='Download reviewed report')).to_be_hidden()
 mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 mobile.goto(url)
 assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 mobile.get_by_role('button',name='Use keyword rules').click()
 expect(mobile.get_by_role('heading',name='Review source notes')).to_be_visible()
 assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
 if mode=='semantic': mobile.screenshot(path=root/'screenshots/03-mobile.png',full_page=True)
 print('Browser passed:',mode,'matching, human review, citations, export and mobile layout',flush=True)
 browser.close()
