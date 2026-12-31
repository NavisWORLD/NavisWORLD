"""Phone-sized browser with synthetic BYOK token and fixture relay; no external inference."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
import json, os
root=Path(__file__).resolve().parents[1]/'docs'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
model='@cf/google/gemma-4-26b-a4b-it'; key='fixture_cloudflare_api_token_1234'
endpoint='https://zeref-workers-ai-relay.pheras-king.workers.dev/accounts/'+'a'*32
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(**({'executable_path':os.environ['CHROMIUM_EXECUTABLE']} if os.environ.get('CHROMIUM_EXECUTABLE') else {}))
  page=browser.new_page(**pw.devices['iPhone 15 Pro']); requests=[]
  page.route('https://**/*',lambda route:route.fulfill(status=503,body=''))
  def relay(route):
   r=route.request; headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'}
   if r.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
   requests.append((r.method,r.url,r.headers.get('authorization'),r.post_data));assert r.headers.get('authorization')=='Bearer '+key
   if r.method=='GET':return route.fulfill(status=200,headers=headers,json={'data':[{'id':model}]})
   assert json.loads(r.post_data)['messages']==[{'role':'user','content':'Explain photosynthesis.'}]
   return route.fulfill(status=200,headers={**headers,'content-type':'text/event-stream'},body='data: {"choices":[{"delta":{"content":"Plants use sunlight to make sugars."}}]}\n\ndata: [DONE]\n\n')
  page.route('https://zeref-workers-ai-relay.pheras-king.workers.dev/**',relay)
  page.goto(origin+'/index.html');page.click('#settings-open')
  expect(page.locator('#settings-cloudflare-setup')).to_be_visible()
  expect(page.locator('#autonomous-teacher-study')).not_to_be_checked()
  page.check('#autonomous-teacher-study');expect(page.locator('#autonomous-teacher-status')).to_contain_text('On')
  assert not requests
  page.locator('#advanced-memory > summary').click()
  expect(page.locator('#git-memory-status')).to_contain_text('0 ledger events')
  expect(page.locator('#public-memory-opt-in')).not_to_be_checked()
  expect(page.locator('#public-memory-editor')).not_to_be_visible()
  page.check('#public-memory-opt-in');expect(page.locator('#public-memory-editor')).to_be_visible()
  page.fill('#public-memory-text','A triangle has three sides.')
  expect(page.locator('#public-memory-status')).to_contain_text('Draft saved locally')
  with page.expect_download() as d:
   page.click('#public-memory-download')
  assert Path(d.value.path()).read_text()=='A triangle has three sides.\n'
  assert not requests
  page.locator('#advanced-memory > summary').click()
  assert not page.locator('#advanced-providers').evaluate('(e)=>e.open')
  page.click('#settings-cloudflare-setup')
  expect(page.locator('#provider-select')).to_have_value('cloudflare-workers-ai')
  expect(page.locator('#settings-cloudflare-status')).to_contain_text('Cloudflare setup open')
  assert page.locator('#advanced-providers').evaluate('(e)=>e.open')
  assert not requests and page.evaluate("localStorage.getItem('zeref.turnTeacher.v1')") is None
  expect(page.locator('#provider-model')).to_have_value(model);page.fill('#provider-endpoint',endpoint);page.fill('#provider-key',key)
  page.click('#provider-test');expect(page.locator('#provider-status')).to_contain_text('Connected',timeout=15000)
  page.click('#provider-turn-teacher');expect(page.locator('#provider-status')).to_contain_text('First ask one public lesson');assert not page.locator('#provider-turn-teacher').is_checked()
  page.fill('#provider-prompt','Explain photosynthesis.');page.check('#provider-charge');page.click('#provider-ask')
  expect(page.locator('#provider-status')).to_contain_text('Teacher candidate saved locally',timeout=20000)
  assert len([r for r in requests if r[0]=='POST'])==1
  expect(page.locator('#git-memory-status')).to_contain_text('1 ledger events')
  page.check('#provider-turn-teacher');expect(page.locator('#provider-status')).to_contain_text('Cloud turn teacher enabled')
  expect(page.locator('#provider-public-context')).not_to_be_checked()
  page.check('#provider-public-context');expect(page.locator('#provider-status')).to_contain_text('Public lesson follow-ups enabled')
  assert len([r for r in requests if r[0]=='POST'])==1
  page.locator('#model-shelf-settings > summary').click();expect(page.locator('#cloud-mode-card .cloud-mode-status')).to_contain_text('Cloud mode active')
  state=page.evaluate("JSON.parse(localStorage.getItem('zeref.turnTeacher.v1'))")
  assert state['model']==model and state['providerId']=='cloudflare-workers-ai' and key not in json.dumps(state)
  page.reload();page.wait_for_timeout(400)
  if not page.locator('#settings-sheet').is_visible():page.click('#settings-open')
  expect(page.locator('#autonomous-teacher-study')).to_be_checked()
  if not page.locator('#advanced-memory').evaluate('(e)=>e.open'):page.locator('#advanced-memory > summary').click()
  expect(page.locator('#git-memory-status')).to_contain_text('latest head verified')
  expect(page.locator('#git-memory-status')).to_contain_text('1 ledger events')
  expect(page.locator('#public-memory-opt-in')).to_be_checked()
  expect(page.locator('#public-memory-text')).to_have_value('A triangle has three sides.')
  page.uncheck('#public-memory-opt-in');expect(page.locator('#public-memory-editor')).not_to_be_visible()
  page.uncheck('#autonomous-teacher-study')
  page.locator('#advanced-memory > summary').click()
  if not page.locator('#advanced-providers').evaluate('(e)=>e.open'):page.locator('#advanced-providers > summary').click()
  expect(page.locator('#provider-turn-teacher')).to_be_checked(timeout=15000)
  expect(page.locator('#provider-public-context')).to_be_checked()
  page.uncheck('#provider-public-context');assert page.evaluate("localStorage.getItem('zeref.turnTeacherPublicContext.v1')") is None
  assert len([r for r in requests if r[0]=='POST'])==1
  page.locator('#provider-turn-teacher').uncheck();assert page.evaluate("localStorage.getItem('zeref.turnTeacher.v1')") is None
  page.locator('#advanced-memory > summary').click()
  expect(page.locator('#public-training-opt-in')).not_to_be_checked()
  expect(page.locator('#public-growth-opt-in')).not_to_be_checked()
  page.check('#public-training-opt-in')
  page.fill('#public-training-question','What is a compass used for?')
  page.fill('#public-training-answer','A compass indicates direction.')
  page.click('#public-training-preview');expect(page.locator('#public-training-submit')).to_be_visible()
  expect(page.locator('#public-training-review')).to_contain_text('public_training_consent')
  assert 'github.com/NavisWORLD/The-beast-box-/issues/new?' in page.get_attribute('#public-training-submit','href')
  page.uncheck('#public-training-opt-in');expect(page.locator('#public-training-submit')).not_to_be_visible()
  page.check('#public-growth-opt-in');page.click('#public-growth-preview')
  expect(page.locator('#public-growth-review')).to_contain_text('user reviewed aggregate only')
  expect(page.locator('#local-private-delete')).to_be_disabled()
  page.check('#local-private-delete-confirm');page.click('#local-private-delete')
  expect(page.locator('#local-private-delete-result')).to_contain_text('Local learning databases and named drafts deleted',timeout=30000)
  assert page.evaluate("localStorage.getItem('zeref-pending-teacher-v1')") is None
  assert page.evaluate("localStorage.getItem('zeref.providerKeys.v1')") is not None
  assert len([r for r in requests if r[0]=='POST'])==1
  browser.close();print('Workers AI mobile UI: catalog-only does not arm, verified candidate arms, reload persists, Stop revokes, no extra POST PASS')
finally: server.shutdown()
