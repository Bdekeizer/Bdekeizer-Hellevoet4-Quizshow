"""Private H4 local regression. From quizshow/: BASE_URL=http://127.0.0.1:8787 python tests/mobile_browser.py"""
import os, re, sys, time, uuid
from pathlib import Path
from urllib.parse import urlparse
from collections import defaultdict
from playwright.sync_api import sync_playwright
base=os.getenv('BASE_URL','http://127.0.0.1:8787').rstrip('/')
if urlparse(base).hostname not in ['127.0.0.1','localhost','::1']:
    raise SystemExit('Local preview only')
key=os.getenv('HOST_KEY','local-test-only')
directory=Path(os.getenv('MEDIA_DIR','private-content/release')).resolve()
failures=defaultdict(list)
needs_scroll=defaultdict(list)
checked_videos=[]
def ui_test(page, tag, step, ordinal=0, size=None, choices=None):
    if size: page.set_viewport_size(dict(width=size[0],height=size[1]))
    report = page.evaluate("""() => {
      const bad=[], opts=Array.from(document.querySelectorAll('button[data-option]'));
      const q=document.querySelector('.question'), root=document.documentElement;
      const vw=innerWidth, vh=innerHeight;
      if(root.scrollWidth>vw+1)bad.push('horizontal '+root.scrollWidth+'px');
      let last=0;
      for(const el of [q,...opts].filter(Boolean)){
        const rect=el.getBoundingClientRect();
        if(rect.width<=0 || rect.height<=0 || rect.left<-1 || rect.right>vw+1)bad.push('bounds '+el.className.split(' ')[0]);
        if(el.scrollWidth>el.clientWidth+2 || el.scrollHeight>el.clientHeight+2)bad.push('clipped '+el.className.split(' ')[0]);
        if(el.tagName==='BUTTON'){
          if(rect.height<44 || rect.width<44)bad.push('small tap target');
          last=Math.max(last,rect.bottom+scrollY);
          if(rect.bottom+scrollY>root.scrollHeight+1)bad.push('unreachable');
        }
      }
      return {vw,vh,opts:opts.length,prompt:!!q,bad:[...new Set(bad)],scroll:Math.max(0,last-vh)};
    }""")
    label=f"{tag} {report['vw']}x{report['vh']} {step}"
    if choices is not None and (report['opts']!=choices or not report['prompt']): report['bad'].append('missing question or options')
    for problem in report['bad']:failures[label+' '+problem].append(ordinal)
    if report['scroll']>1:needs_scroll[label].append((ordinal,round(report['scroll'])))
def do_media(tv,expected,n,which):
    if not expected:return
    try:
        # Match named local file, not just a video left on screen from an earlier question.
        tv.wait_for_function("""(name)=>[...document.querySelectorAll('video')].some(v=>{
          const f=window.__h4files.get(v.currentSrc||v.src);
          return f===name && v.getBoundingClientRect().width>0 && v.readyState>=1 && v.duration>0 && v.videoWidth>0
        })""",arg=expected,timeout=3200)
        data=tv.evaluate("""async name=>{
          const v=[...document.querySelectorAll('video')].find(v=>window.__h4files.get(v.currentSrc||v.src)===name && v.getBoundingClientRect().width>0);
          const t=v.currentTime;v.muted=true;
          try { await Promise.race([v.play(),new Promise((_,reject)=>setTimeout(()=>reject(Error('play timeout')),2000))]);
            await new Promise(resolve=>setTimeout(resolve,150));
            const delta=v.currentTime-t;v.pause();return [delta>0 || v.ended, v.videoWidth, v.videoHeight];
          }catch(e){return [false,0,0]}
        }""",expected)
        if not data[0]:failures['TV '+which+' playback failed'].append(n)
        else:checked_videos.append(expected)
    except Exception:
        names=tv.evaluate("()=>[...document.querySelectorAll('video')].map(v=>[window.__h4files.get(v.currentSrc||v.src)||'other',v.readyState,v.error?.code])")
        failures['TV '+which+' metadata or filename mismatch '+str(names)].append(n)
def run():
  with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), args=['--disable-background-timer-throttling','--disable-renderer-backgrounding'])
    hostctx=browser.new_context(viewport={'width':1366,'height':768})
    host=hostctx.new_page()
    playerctx=browser.new_context(is_mobile=True,has_touch=True,device_scale_factor=1,viewport={'width':360,'height':640})
    phone=playerctx.new_page()
    tv=hostctx.new_page()
    tv.add_init_script("""(() => {
       const orig=URL.createObjectURL.bind(URL);window.__h4files=new Map();
       URL.createObjectURL=file=>{const url=orig(file);window.__h4files.set(url,file.name);return url};
    })()""")
    for p,r in [(phone,'mobile'),(tv,'TV'),(host,'host')]:
       p.set_default_timeout(6000)
       p.on('pageerror',lambda e,r=r:failures[r+' '+e.name].append('JS'))
    host.goto(base+'/host')
    host.fill('#pw',key);host.click('#loginForm button');host.click('#create')
    link=host.locator('a[href^="/display/"]').get_attribute('href')
    code=link.split('/')[-1];api=base+'/api/room/'+code
    tv.goto(base+link);tv.wait_for_selector('.qr img')
    # Simulate browsers requiring a gesture for the first unmuted play.
    tv.evaluate('''() => {
      const original=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){
        HTMLMediaElement.prototype.play=original;
        return Promise.reject(new DOMException('Gesture required','NotAllowedError'));
      };
    }''')
    host.click('#playIntro');tv.wait_for_selector('#startSound');tv.click('#startSound')
    tv.wait_for_function('''()=>{const v=document.querySelector('#introLayer video');
      return v && !v.muted && v.currentTime>0 && v.clientWidth>innerWidth*.7}''')
    tv.wait_for_selector('#startSound',state='hidden')
    host.click('[data-cue="stop"]');tv.wait_for_selector('#introLayer',state='hidden')
    if directory.is_dir():
        tv.set_input_files('#mediaFolder',str(directory));print('TV media picker loaded',flush=True)
    else:raise RuntimeError('Provide private-content/release and build with the event bank')
    phone.goto(base+'/join/'+code)
    phone.wait_for_selector('#name')
    phone.wait_for_selector('#albumCover img')
    sizes=[(360,640),(390,844),(844,390)]
    for size in sizes:ui_test(phone,'player','join',size=size)
    phone.fill('#name','Testspeler')
    phone.click('#nameForm button');phone.wait_for_url('**/play/*');phone.wait_for_selector('#connection')
    for size in sizes:ui_test(phone,'player','lobby',size=size)
    def snapshot():
        return host.evaluate("""async url=>{const r=await fetch(url);if(!r.ok)throw Error('snapshot '+r.status);return r.json()}""",api+'/snapshot?role=host')
    state=snapshot()
    def step(command):
        nonlocal state
        data={'type':command,'commandId':str(uuid.uuid4()),'expectedPhase':state['phase'],'questionId':(state.get('question') or {}).get('id'),'seconds':None}
        host.evaluate("""async ([url,data])=>{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});if(!r.ok)throw Error('command '+r.status+' '+(await r.text()).slice(0,100))}""",[api+'/command',data])
        state=snapshot()
    step('START')
    score=0
    for i in range(1,51):
        q=state['question'];assert q['ordinal']==i
        media=q.get('media') or {}
        if media.get('before'):
            do_media(tv,media['before'],i,'before')
            tv.evaluate("()=>window.lastVideo=document.querySelector('video')")
        step('OPEN')
        phone.wait_for_function(r"""(q)=>{const a=document.querySelector('.question');return a && a.textContent.trim().replace(/\s+/g,' ').includes(q.trim().replace(/\s+/g,' ')) && document.querySelector('button[data-option]:enabled')}""",arg=q['prompt'])
        for size in sizes:
            ui_test(phone,'player','open',i,size,len(q['options']))
        if media.get('before'):
            assert tv.evaluate("()=>window.lastVideo===document.querySelector('video')")
        choice=None
        if media.get('before') or i in [1,11,21,31]:
            # Exercise real touch on both narrow and wide layouts, including the last answer.
            phone.set_viewport_size(dict(width=360,height=640) if i%2 else dict(width=844,height=390))
            with phone.expect_response(lambda r:r.url.endswith('/vote')) as result:
                phone.locator('button[data-option]').last.tap()
            if result.value.status!=200:failures['mobile vote'].append(i)
            choice=q['options'][-1]['id']
            phone.wait_for_selector(f'button[data-option="{choice}"][aria-pressed=true]')
            if i==1:
                for size in sizes:ui_test(phone,'player','selected',i,size,len(q['options']))
                choice=q['options'][0]['id']
                phone.tap(f'button[data-option="{choice}"]:enabled')
                phone.wait_for_selector(f'button[data-option="{choice}"][aria-pressed=true]')
        step('CLOSE')
        assert state['voteCount']==int(choice is not None)
        if media.get('after'):
            step('OUTCOME')
            assert 'result' not in state or state['result'] is None
            do_media(tv,media['after'],i,'after')
            phone.wait_for_selector('.phase-OUTCOME .video')
        step('REVEAL')
        phone.wait_for_function("n=>state.phase==='REVEALED' && state.question.ordinal===n",arg=i)
        delta=1000 if choice==state['result']['correct'] else 0
        score+=delta
        assert phone.evaluate("[state.ownVote,state.ownDelta,state.ownScore]")==[choice,delta,score]

        if i==1 or i==10 or i==30 or i>=40:
            phone.wait_for_selector('.answer.correct')
            for size in sizes:ui_test(phone,'player','reveal',i,size,len(q['options']))
        if i in (10,30,40):
            step('STANDINGS');phone.wait_for_selector('.ranking')
            for size in sizes:ui_test(phone,'player','standings',i,size)
            step('BREAK');phone.wait_for_selector('.ranking',state='detached')
            for size in sizes:ui_test(phone,'player','break',i,size)
        step('NEXT')
        if i%10==0:print('Completed',i,'questions | video playbacks',len(checked_videos),'| issues',len(failures),flush=True)
    assert len(checked_videos)==23
    assert state['phase']=='FINISHED';phone.wait_for_selector('.ranking')
    for size in sizes:ui_test(phone,'player','end',size=size)
    browser.close()
if __name__=='__main__':
    try: run()
    finally:
       print('Checked video files:',checked_videos)
       for name,rows in needs_scroll.items():print(name, 'vertical scroll needed on',len(rows),'max',max(d for i,d in rows),'px')
       for msg,nums in failures.items():print('FAIL',msg,nums[:12])
    if failures:sys.exit(1)
    print('PASS 50 questions / 3 phone sizes, player choices and touch, live host and TV.')
