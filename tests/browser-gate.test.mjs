import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const gateScript=html.match(/<script id="mm-browser-gate-bootstrap">([\s\S]*?)<\/script>/)[1];
const android='Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36';
const webview='Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
const ios='Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const safari=ios+' Version/18.3 Mobile/15E148 Safari/604.1';
const wk=ios+' Mobile/15E148';
const desktop='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
const blockedUAs=[
 [webview,'Android WebView'],
 [webview.replace('; wv',''),'Android Version/4.0'],
 [android+' [FB_IAB/FB4A;FBAV/123.0.0;]','Facebook'],
 [safari+' [FBAN/MessengerForiOS;FBAV/500.0;]','Messenger'],
 [android+' Instagram 363.0.0','Instagram'],
 [android+' Telegram-Android/11.0','Telegram'],
 [android+' WhatsApp/2.25','WhatsApp'],
 [android+' Viber/23.0','Viber'],
 [safari+' Snapchat/13.0','Snapchat'],
 [android+' TikTok/39.0','TikTok'],
 [android+' Line/15.0','LINE'],
 [android+' MicroMessenger/8.0','WeChat'],
 [android+' GSA/355.0','Google app'],
 [wk,'generic iOS WKWebView'],
];
function runGate(ua,{framed=false,standalone=false,platformStandalone=false,touch=0,brands=[]}={}){
 const window={matchMedia:()=>({matches:standalone})};window.self=window;window.top=framed?{}:window;
 let marked=false,listener=0;
 const document={documentElement:{setAttribute:(name)=>{assert.equal(name,'data-mm-browser-blocked');marked=true}},addEventListener:(type)=>{assert.equal(type,'DOMContentLoaded');listener++}};
 new Script(gateScript).runInNewContext({window,document,navigator:{userAgent:ua,maxTouchPoints:touch,standalone:platformStandalone,userAgentData:{brands}}});
 assert.equal(window.mmBrowserBlocked,marked);
 assert.equal(listener,marked?1:0);
 return marked;
}
test('in-app browser protection catches common messenger signatures and generic WebViews',()=>{
 for(const [ua,name] of blockedUAs)assert.equal(runGate(ua),true,name);
 assert.equal(runGate(android,{framed:true}),true,'embedded iframe');
 assert.equal(runGate(android,{brands:[{brand:'Android WebView'}]}),true,'WebView client hint');
 assert.equal(runGate(webview+' Instagram 363.0',{standalone:true}),true,'app-specific marker is not bypassed by display mode');
});
test('external browser detection does not block Android, iOS, desktop or home-screen apps',()=>{
 for(const ua of [android,android+' SamsungBrowser/27.0',android.replace('Chrome/133.0.0.0','Firefox/133.0'),desktop,desktop+' Edg/133.0.0.0',desktop.replace('Chrome/133.0.0.0','Firefox/133.0'),safari,ios+' CriOS/133.0 Mobile/15E148 Safari/604.1',ios+' FxiOS/133.0 Mobile/15E148',ios+' EdgiOS/133.0 Mobile/15E148',ios+' DuckDuckGo/7 Mobile/15E148',ios+' OPiOS/5.0 Mobile/15E148'])assert.equal(runGate(ua),false,ua);
 const ipad='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko)';
 assert.equal(runGate(ipad+' Version/18.3 Safari/605.1.15',{touch:5}),false,'desktop-mode iPad Safari');
 assert.equal(runGate(ipad,{touch:5}),true,'desktop-mode iPad WKWebView');
 assert.equal(runGate(wk,{standalone:true}),false,'installed PWA display mode');
 assert.equal(runGate(wk,{platformStandalone:true}),false,'iOS home-screen PWA');
});
test('guard runs before game and localization startup, with no continue-in-app control',()=>{
 assert.ok(html.indexOf('id="mm-browser-gate-bootstrap"')<html.indexOf('id="mm-i18n-bootstrap"'));
 assert.match(html,/if\(window\.mmBrowserBlocked\)return;\s*const dict=/);
 assert.match(html,/if\(!window\.mmBrowserBlocked\)\{\s*const D=/);
 assert.doesNotMatch(html,/id="mm-gate-continue"/);
});
if(process.env.MM_BROWSER==='1'){
 test('Chromium: messenger gate, complete invite handoff, external browser and iframe',async()=>{
  const {chromium}=await import('playwright');
  const browser=await chromium.launch({headless:true});
  const address='https://mm-gate.test/monoMannheim/?room=123456&lang=uk#invite';
  try{
   for(const [ua,lang,androidDevice] of [[webview,'uk-UA',true],[safari+' [FBAN/MessengerForiOS;FBAV/500.0;]','de-DE',false],[android+' Telegram-Android/11.0','ar',true]]){
    const c=await browser.newContext({userAgent:ua,locale:lang,viewport:{width:320,height:680},serviceWorkers:'block'});
    const p=await c.newPage(),errors=[];let calls=0;
    p.on('pageerror',err=>errors.push(err.message));
    await p.route('**/api/room',async r=>{calls++;await r.abort()});
    await p.route('https://mm-gate.test/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
    await p.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedURL=text}},configurable:true})});
    await p.goto(address);
    const gate=p.locator('#mm-browser-gate');
    await gate.waitFor();
    assert.equal(await p.locator('#room-name').count(),0,'game script must not mount lobby');
    assert.equal(await p.locator('#mm-language').count(),0,'game localization must not mount');
    assert.equal(await p.locator('#mm-card-materials').count(),0,'game materials must not mount');
    assert.equal(await p.locator('#mm-gate-url').inputValue(),address);
    assert.equal(await p.locator('#mm-gate-open').isVisible(),androidDevice);
    if(androidDevice){
     const href=await p.locator('#mm-gate-open').getAttribute('href');
     assert.ok(href.startsWith('intent://mm-gate.test/monoMannheim/?room=123456&lang=uk#invite#Intent;scheme=https;package=com.android.chrome;'));
     assert.ok(href.includes('S.browser_fallback_url='+encodeURIComponent(address)));
    }
    await p.locator('#mm-gate-copy').click();
    assert.equal(await p.evaluate(()=>window.copiedURL),address);
    for(const l of ['uk','de','en','tr','ar']){
     await p.locator('#mm-gate-language').selectOption(l);
     assert.equal(await gate.getAttribute('lang'),l);
     assert.equal(await gate.getAttribute('dir'),l==='ar'?'rtl':'ltr');
     assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow: '+l);
    }
    assert.equal(calls,0,'no API calls from gate');
    assert.deepEqual(errors,[]);
    await c.close();
   }
   for(const ua of [android,safari,desktop]){
    const p=await browser.newPage({userAgent:ua,locale:'en',serviceWorkers:'block'});
    await p.route('https://mm-gate.test/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
    await p.goto(address,{referer:'https://t.me/'});
    await p.locator('#room-code').waitFor();
    assert.equal(await p.locator('#room-code').inputValue(),'123456');
    assert.equal(await p.locator('#mm-browser-gate').isVisible(),false);
    await p.close();
   }
   const p=await browser.newPage({userAgent:desktop,serviceWorkers:'block'});
   await p.route('https://mm-gate.test/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
   await p.route('https://preview.test/',r=>r.fulfill({contentType:'text/html',body:'<iframe src="'+address+'"></iframe>'}));
   await p.goto('https://preview.test/');
   await p.frameLocator('iframe').locator('#mm-browser-gate').waitFor();
   assert.equal(await p.frameLocator('iframe').locator('#room-name').count(),0);
   await p.close();
  }finally{await browser.close()}
 });
}
