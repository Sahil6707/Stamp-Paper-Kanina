from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from pathlib import Path
root=Path(__file__).resolve().parents[1]
s=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'site')))
Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as p:
 browser=p.chromium.launch(args=['--no-sandbox'])
 page=browser.new_page()
 errs=[]
 page.on('pageerror',lambda e:errs.append(str(e)))
 page.route('https://**/*',lambda r:r.abort())
 page.goto(f'http://127.0.0.1:{s.server_port}/')
 assert 'Stamp Paper Kanina' in page.title()
 page.click('#languageBtn')
 assert 'कनीना' in page.locator('.brand').first.inner_text()
 page.click('#languageBtn')
 page.locator('header [data-route=login]').click()
 page.evaluate("""() => { window.calls=[]; db={auth:{signInWithOtp:async x=>(calls.push(x),{error:null}),verifyOtp:async x=>(calls.push(x),{error:{message:'expired'}}),signInWithOAuth:async x=>(calls.push(x),{error:null})}} }""")
 page.fill('#authEmail','fixture@example.invalid')
 page.locator('#authForm button').click()
 assert page.locator('#resendCode').is_disabled()
 page.fill('#otp','123456');page.locator('#authForm button').click()
 assert 'expired' in page.locator('#feedback').inner_text()
 page.click('#useGoogle')
 assert page.evaluate('calls.map(x=>x.provider||x.type||x.email)')==['fixture@example.invalid','email','google']
 page.goto(f'http://127.0.0.1:{s.server_port}/kanina-stamp-paper/')
 assert page.locator('h1').count()==1
 assert not errs,errs
 browser.close()
s.shutdown()
print('PASS branding, Hindi, guide, OTP inputs, cooldown, verification error and Google authorization dispatch (mock auth)')
