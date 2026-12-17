from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for role in ['tenant','landlord','admin']:
  for who in ['guest','wrong',role]:
   p=b.new_page()
   p.on('pageerror',lambda e: print('ERROR',e))
   def serve(r):
    file=r.request.url.split('/')[-1].split('?')[0]
    if file=='config.js':
     mock="""const user=WHO;
     export async function db(){return {
      auth:{getUser:async()=>({data:{user}}),onAuthStateChange:f=>window.change=f,signOut:async()=>({})},
      from:t=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:OK?{status:'approved'}:null}),order:async()=>({data:[]})})
     }}
     """.replace('WHO',"null" if who=='guest' else "{id:'1',app_metadata:{role:'"+who+"'}}").replace('OK',str(who==role).lower())
     r.fulfill(content_type='text/javascript',body=mock+'export function $'+Path(file).read_text().split('export function $')[1])
    elif Path(file).is_file():r.fulfill(path=file)
    else:r.abort()
   p.route('**/*',serve)
   p.goto('http://localhost/'+role+'.html',wait_until='commit')
   target='#portal' if role=='tenant' else '#dashboard'
   if role==who:
    p.wait_for_selector(target,timeout=3000)
    p.evaluate("window.change('SIGNED_OUT',null)")
    p.wait_for_url('**/login.html',timeout=3000)
   elif role=='tenant' or (role=='landlord' and who=='guest'):p.wait_for_url('**/login.html*',timeout=3000)
   else:
    p.wait_for_load_state()
    assert p.locator(target).is_hidden()
   print(role,who,'ok')
   p.close()
