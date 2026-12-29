import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {preview} from './music-preview.mjs';

const [source,backup,clip,playwrightPath,title='Album privé de test']=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(path.resolve(playwrightPath)).href);
const directory=await mkdtemp(path.join(tmpdir(),'bazar-musique-browser-'));
const server=await preview({directory,source,backup,title,password:'preview-owner',guestPassword:'preview-guest'});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const site='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'msedge',headless:true,ignoreDefaultArgs:['--hide-scrollbars']});
try{
  const open=async(password,mobile=false)=>{
    const context=await browser.newContext(mobile?{isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:1}:{viewport:{width:1440,height:950}});
    await context.route('**/*',route=>route.request().url().startsWith(site)?route.continue():route.abort());
    // Stub the external player; no YouTube media is fetched during this regression test.
    await context.route('https://www.youtube-nocookie.com/embed/**',route=>route.fulfill({
      contentType:'text/html',body:`<!doctype html><title>Clip de test</title><script>
        let id,state=-1,position=0;
        function send(event,info){
          parent.postMessage(JSON.stringify({event,info,id,channel:'widget'}),${JSON.stringify(site)});
        }
        function change(next){
          state=next;
          send('infoDelivery',{playerState:state,currentTime:position,duration:96});
        }
        addEventListener('message',event=>{
          const message=JSON.parse(event.data);
          if(message.event==='listening'){
            id=message.id;
            send('onReady');
          }else if(message.func==='playVideo')change(1);
          else if(message.func==='pauseVideo')change(2);
          else if(message.func==='seekTo')position=message.args[0];
        });
        document.addEventListener('simulate-block',()=>send('onAutoplayBlocked'));
        document.addEventListener('simulate-private',()=>send('onError',100));
      </script>`
    }));
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(site);
    await page.locator('#familyLogin [name=email]').fill('essai@example.invalid');
    await page.locator('#familyLogin [name=password]').fill(password);
    await page.locator('#familyLogin button').click();
    await page.locator('#musicNavigation').click({timeout:8000}).catch(async error=>{console.log(errors,await page.evaluate(()=>({status:window.BazarCloud?.status,last:window.BazarCloud?.lastError,main:document.querySelector('#main')?.textContent.slice(0,200),nav:document.querySelector('#familyProfiles')?.childElementCount,dialog:document.querySelector('#dialog h2')?.textContent})));throw error;});
    await page.locator('.music-heading').waitFor();
    return {context,page,errors};
  };
  const {context,page:p,errors}=await open('preview-owner');
  const back=page=>page.getByRole('button',{name:'Revenir à Notre musique',exact:true}).click();
  const openRelease=(page,name)=>page.locator('.music-album').filter({hasText:name}).click();
  const editSelected=()=>p.locator('.music-album-card:has(.music-album[aria-pressed=true]) [data-m=edit]');
  async function checkTabAppearance(page,mobile=false){
    await page.mouse.move(0,0); // Compare equal pointer states.
    const placement=mobile?'#globalNav > #budgetNavButton + #musicNavigation':'#familyProfiles ~ #musicShortcut + #settings';
    assert.equal(await page.locator(placement).count(),1);
    if(mobile){
      assert.equal(await page.locator('#musicNavigation').innerText(),'Musique');
      const [music,budget]=await Promise.all([page.locator('#musicNavigation').boundingBox(),page.locator('#budgetNavButton').boundingBox()]);
      assert.ok(music&&budget&&music.x>=budget.x+budget.width&&Math.abs(music.y-budget.y)<=5.5,JSON.stringify({music,budget}));
    }
    const appearance=await page.evaluate(()=>{
      const music=document.querySelector('#musicNavigation'),other=document.querySelector('#globalNav button');
      const detachable=music.closest('#musicShortcut')||music;
      const parent=detachable.parentElement,next=detachable.nextElementSibling;
      const profiles=document.querySelector('#familyProfiles');
      const avatarBounds=()=>[...profiles.querySelectorAll('[data-user-profile]')].map(button=>button.getBoundingClientRect().toJSON());
      const withMusic=avatarBounds();
      detachable.remove();
      const withoutMusic=avatarBounds();
      parent.insertBefore(detachable,next);
      const bounds=music.getBoundingClientRect();
      const accessible=withMusic.every(rect=>Math.min(rect.right,bounds.right)<=Math.max(rect.left,bounds.left)||Math.min(rect.bottom,bounds.bottom)<=Math.max(rect.top,bounds.top));
      function style(el){
        const s=getComputedStyle(el);
        return ['backgroundColor','color','borderTopColor','borderBottomColor','borderBottomWidth','borderTopLeftRadius','fontSize','fontWeight','boxShadow'].map(k=>s[k]);
      }
      const active=other.classList.contains('active'),aria=other.getAttribute('aria-current');
      other.classList.add('active');other.setAttribute('aria-current','page');
      const current=[style(other),style(music)];
      other.classList.remove('active');other.removeAttribute('aria-current');
      music.classList.remove('active');music.removeAttribute('aria-current');
      const inactive=[style(other),style(music)];
      music.classList.add('active');music.setAttribute('aria-current','page');
      other.classList.toggle('active',active);
      if(aria)other.setAttribute('aria-current',aria);
      return {current,inactive,withMusic,withoutMusic,accessible};
    });
    assert.deepEqual(appearance.withMusic,appearance.withoutMusic);
    assert.ok(appearance.accessible);
    if(!mobile){
      const layout=await page.evaluate(()=>{
        const music=document.querySelector('#musicNavigation'),settings=document.querySelector('#settings');
        return {note:music.innerText,music:music.getBoundingClientRect().toJSON(),
          settings:settings.getBoundingClientRect().toJSON(),
          musicRadius:getComputedStyle(music).borderRadius,settingsRadius:getComputedStyle(settings).borderRadius};
      });
      assert.equal(layout.note,'♫');
      assert.equal(layout.musicRadius,layout.settingsRadius);
      assert.ok(Math.abs(layout.music.width-layout.settings.width)<1);
      assert.ok(Math.abs(layout.music.height-layout.settings.height)<1);
      assert.ok(Math.abs(layout.music.top-layout.settings.top)<1);
      assert.ok(layout.music.right<layout.settings.left);
      return;
    }
    assert.deepEqual(appearance.current[1],appearance.current[0]);
    assert.deepEqual(appearance.inactive[1],appearance.inactive[0]);
    assert.equal(appearance.current[0].at(-1),'none');
    assert.equal(appearance.current[0][2],appearance.inactive[0][2]);
  }
  await checkTabAppearance(p);
  async function checkMusicFonts(page){
    assert.equal(await page.getByRole('button',{name:'Revenir à Notre musique'}).count(),1);
    await page.locator('.music-tracks strong').first().waitFor();
    const fonts=await page.evaluate(()=>{
      const track=getComputedStyle(document.querySelector('.music-tracks strong'));
      const title=getComputedStyle(document.querySelector('.music-song-heading h3'));
      const lyrics=getComputedStyle(document.querySelector('.music-lyrics div'));
      const heading=getComputedStyle(document.querySelector('.music-listen-heading h2'));
      return {track:track.fontFamily,title:title.fontFamily,lyrics:lyrics.fontFamily,heading:heading.fontFamily,
        weight:lyrics.fontWeight,lineRatio:parseFloat(lyrics.lineHeight)/parseFloat(lyrics.fontSize),whiteSpace:lyrics.whiteSpace,
        selected:getComputedStyle(document.querySelector('.music-tracks [aria-pressed=true] strong')).fontWeight,
        other:getComputedStyle(document.querySelector('.music-tracks [aria-pressed=false] strong')).fontWeight,
        lyricsOffset:parseFloat(getComputedStyle(document.querySelector('.music-lyrics h3')).marginBlockStart),
        desktop:innerWidth>850};
    });
    assert.equal(fonts.track,fonts.title);
    assert.equal(fonts.track,fonts.lyrics);
    assert.match(fonts.heading,/Georgia/);
    assert.equal(fonts.weight,'400');
    assert.ok(fonts.lineRatio>=1.7);
    assert.equal(fonts.whiteSpace,'pre-wrap');
    assert.equal(fonts.selected,'700');
    assert.equal(fonts.other,'400');
    assert.equal(fonts.lyricsOffset,fonts.desktop?8:0);
    if(fonts.desktop){
      const fillsColumn=await page.locator('.music-lyrics').evaluate(column=>{
        const text=column.querySelector('div');
        return Math.abs(column.getBoundingClientRect().bottom-text.getBoundingClientRect().bottom)<1
          && getComputedStyle(text).overflowY==='auto';
      });
      assert.ok(fillsColumn);
    }
  }
  async function checkMusicScroll(page){
    const layout=await page.evaluate(()=>{
      const main=document.querySelector('#main');
      const detail=main.querySelector('.music-detail'),stage=main.querySelector('.music-stage');
      const tracks=detail.querySelector('.music-tracks'),lyrics=detail.querySelector('.music-lyrics>div');
      const player=document.querySelector('.music-player');
      const before=lyrics.textContent;
      lyrics.textContent=Array.from({length:85},(_,index)=>'Ligne de test '+index).join('\n');
      const fits=main.scrollHeight<=main.clientHeight+1&&detail.getBoundingClientRect().bottom<=player.getBoundingClientRect().top+1;
      const tracksCanScroll=tracks.scrollHeight>tracks.clientHeight;
      tracks.scrollTop=100;
      lyrics.scrollTop=100;
      main.scrollTop=100;
      const result={fits:fits&&main.scrollTop===0,ratio:Math.abs(stage.offsetWidth/stage.offsetHeight-16/9)<.025,
        tracks:tracksCanScroll&&tracks.scrollTop>0,lyrics:lyrics.scrollTop>0};
      tracks.scrollTop=0;lyrics.textContent=before;lyrics.scrollTop=0;
      return result;
    });
    assert.deepEqual(layout,{fits:true,ratio:true,tracks:true,lyrics:true});
  }
  await p.locator('.music-album').filter({hasText:title}).waitFor();
  await p.waitForFunction(()=>document.querySelector('.music-album img')?.naturalWidth>0);
  const thumbnail=await p.locator('.music-album img').first().evaluate(img=>({
    source:img.currentSrc.split(':')[0],edge:Math.max(img.naturalWidth,img.naturalHeight)
  }));
  assert.deepEqual(thumbnail,{source:'blob',edge:512});
  assert.equal(await p.locator('.music-detail,.music-lyrics,.music-stage').count(),0);
  assert.equal(await p.locator('.music-player').isVisible(),false);
  assert.ok((await p.locator('.music-album').first().innerText()).includes(title));
  assert.equal(await p.locator('.music-album').first().getByLabel('Album privé').count(),0);
  assert.equal(await p.locator('.music-album').first().locator('.music-release').innerText(),'PhilD · Album');
  await openRelease(p,title);
  assert.equal(await p.locator('.music-albums').count(),0);
  await p.waitForFunction(()=>document.querySelector('.music-stage img')?.naturalWidth>512);
  assert.match(await p.locator('.music-stage img').getAttribute('src'),/preview\/file\//);
  assert.equal(await p.locator('.music-tracks li').count(),(await readdir(source)).filter(f=>f.endsWith('.mp3')).length);
  await checkMusicFonts(p);
  for(const viewport of [{width:1440,height:650},{width:768,height:1024}]){
    await p.setViewportSize(viewport);
    await checkMusicScroll(p);
  }
  await p.setViewportSize({width:1440,height:950});
  const play=p.locator('.music-player [data-m=play]');
  assert.equal(await play.getAttribute('data-state'),'play');
  assert.equal(await play.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(117, 74, 44)');
  assert.equal(await play.evaluate(el=>getComputedStyle(el).borderRadius),'50%');
  assert.equal(await p.locator('.music-transport [data-m=next]').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
  await p.locator('.music-transport [data-m=shuffle]').click();
  assert.equal(await p.locator('.music-transport [data-m=shuffle]').getAttribute('aria-pressed'),'true');
  await p.locator('.music-transport [data-m=shuffle]').click();
  assert.equal(await p.locator('audio[src]').count(),0);
  await p.locator('.music-tracks button').first().click();
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>media.currentTime>0));
  assert.equal(await play.getAttribute('data-state'),'pause');
  await back(p);
  assert.equal(await p.locator('.music-lyrics,.music-tracks,.music-stage').count(),0);
  assert.equal(await p.locator('audio').evaluate(audio=>!audio.paused),true);
  await openRelease(p,title);
  await p.locator('#globalNav').getByRole('button',{name:'Courses',exact:true}).click();
  await p.locator('.courses-board').waitFor();
  assert.equal(await p.locator('.music-page').count(),0);
  const borderVisible=await p.evaluate(()=>{
    const header=document.querySelector('header'),nav=document.querySelector('#globalNav');
    const active=nav.querySelector('[aria-current=page]');
    const compact=header.classList.contains('budget-inline-nav');
    header.classList.add('budget-inline-nav');
    const bounds=active.getBoundingClientRect(),scrollArea=nav.getBoundingClientRect();
    const settings=getComputedStyle(active);
    const edge=bounds.top+0.5;
    const visible=edge>=scrollArea.top&&document.elementFromPoint(bounds.left+bounds.width/2,edge)===active;
    if(!compact)header.classList.remove('budget-inline-nav');
    return visible&&settings.borderTopWidth==='1px'&&settings.boxShadow==='none';
  });
  assert.ok(borderVisible);
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('audio')].some(media=>!media.paused)),true);
  await p.locator('#globalNav').getByRole('button',{name:'Stock',exact:true}).click();
  await p.locator('.sr-page').waitFor();
  await p.locator('.music-player [data-m=next]').click();
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>media.currentTime>0));
  await p.locator('#musicNavigation').click();
  const displayed=await p.locator('.music-tracks [aria-pressed=true] strong').innerText();
  assert.equal(displayed,await p.locator('.music-tracks button').nth(1).locator('strong').innerText());
  assert.equal(await p.locator('.music-song-heading h3').innerText(),displayed);
  assert.equal(await p.locator('.music-now strong').innerText(),displayed);
  assert.equal(await p.locator('.music-tracks [aria-pressed=true]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
  await p.locator('#globalNav').getByRole('button',{name:'À TABLE !',exact:true}).click();
  const award=p.locator('#weeklyRecipeAward');
  await award.waitFor();
  const withPlayer=await award.boundingBox();
  const overlay=await p.locator('.music-player').evaluate(el=>{
    const rect=el.getBoundingClientRect();
    const card=document.querySelector('#weeklyRecipeAward').getBoundingClientRect();
    const y=Math.min(card.bottom,rect.bottom)-1;
    return {fixed:getComputedStyle(el).position==='fixed',bottom:rect.bottom,viewport:innerHeight,
      above:y<rect.top||el.contains(document.elementFromPoint(card.left+card.width/2,y))};
  });
  assert.ok(overlay.fixed&&overlay.above&&Math.abs(overlay.bottom-overlay.viewport)<1);
  await p.getByRole('button',{name:'Arrêter et masquer le lecteur'}).click();
  assert.equal(await p.locator('.music-player').isVisible(),false);
  assert.equal(await p.locator('audio[src]').count(),0);
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await award.boundingBox(),withPlayer);
  await p.locator('#musicNavigation').click();
  await back(p);
  await openRelease(p,title);
  assert.equal(await p.locator('.music-player').isVisible(),false);
  await p.locator('.music-tracks button').first().click();
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>media.currentTime>0));
  await p.locator('.music-player [data-m=play]').click();
  await back(p);
  async function checkSavePlacement(page){
    const button=page.locator('.music-form').getByRole('button',{name:'Enregistrer',exact:true});
    const layout=await button.evaluate(el=>{
      const save=el.getBoundingClientRect();
      const actions=el.parentElement.getBoundingClientRect();
      const fields=el.closest('form').querySelector('[data-field=title]').getBoundingClientRect();
      return {right:Math.abs(save.right-actions.right),visible:save.right<=window.innerWidth&&save.bottom<fields.top,
        background:getComputedStyle(el).backgroundColor};
    });
    assert.ok(layout.right<2&&layout.visible);
    const uploadSizes=await page.locator('.music-form').evaluate(form=>{
      return ['tracks','cover'].map(kind=>{
        const {height,width}=form.querySelector('[data-file='+kind+']').getBoundingClientRect();
        return [height,width];
      });
    });
    assert.deepEqual(uploadSizes[0],uploadSizes[1]);
    assert.ok(await button.evaluate(el=>el.closest('.music-edit').nextElementSibling.matches('.music-albums')));
    assert.ok(await button.evaluate(el=>{
      const save=el.getBoundingClientRect();
      return save.top>=0&&save.bottom<=window.innerHeight;
    }));
    assert.ok(['rgb(117, 74, 44)','rgb(101, 52, 31)'].includes(layout.background));
  }
  await p.getByRole('button',{name:/Ajouter une création/}).click();
  await checkSavePlacement(p);
  const files=(await readdir(source)).filter(f=>f.endsWith('.mp3')).sort().slice(0,2).map(f=>path.join(source,f));
  await p.locator('.music-form').getByLabel('Titre',{exact:true}).fill('Essai navigateur');
  await p.locator('.music-form').getByLabel('Type de sortie').selectOption('single');
  await p.locator('.music-form').getByLabel('Date de sortie').fill('2026-12-27');
  await p.locator('.music-form').getByLabel('Artiste',{exact:true}).selectOption('');
  await p.locator('.music-form').getByLabel('Nom du nouvel artiste').fill('Audrey');
  await p.locator('[data-file=tracks]').setInputFiles(files);
  const selectEditTrack=async(page,index)=>{
    const rows=page.locator('[data-edit-select]');
    await rows.nth(index).click();
    assert.equal(await page.locator('[data-track-edit]').count(),1);
    assert.equal(await rows.nth(index).getAttribute('aria-pressed'),'true');
  };
  await selectEditTrack(p,0);
  await p.locator('[data-field=lyrics]').fill('Paroles de la piste A\nDeuxième ligne\n\nCouplet suivant');
  await selectEditTrack(p,1);
  await p.locator('[data-field=lyrics]').fill('Paroles de la piste B');
  await p.getByLabel('Lien du clip YouTube').fill('https://youtu.be/fakeclip123?si=partage');
  await selectEditTrack(p,0);
  assert.match(await p.locator('[data-field=lyrics]').inputValue(),/Couplet suivant/);
  async function checkReturnToTracks(page,index,lyrics){
    const returnButton=page.getByRole('button',{name:'‹ Retour aux titres',exact:true});
    assert.equal(await returnButton.count(),0);
    await page.getByRole('button',{name:'Infos de la création',exact:true}).click();
    assert.equal(await page.locator('[data-track-edit]').count(),0);
    await returnButton.click();
    assert.equal(await page.locator('[data-edit-select]').nth(index).getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('[data-field=lyrics]').inputValue(),lyrics);
    assert.equal(await page.locator('.music-albums').isVisible(),false);
  }
  await checkReturnToTracks(p,0,'Paroles de la piste A\nDeuxième ligne\n\nCouplet suivant');
  assert.equal(await p.locator('[data-edit-select]').count(),2);
  assert.equal(await p.locator('.music-form audio').count(),1);
  await p.locator('.music-form button[type=submit]').click();
  await p.locator('.music-album').filter({hasText:'Essai navigateur'}).waitFor({timeout:15000});
  assert.match(await p.locator('.music-album').first().innerText(),/Essai navigateur/);
  await p.reload();
  await p.locator('#musicNavigation').click();
  await p.locator('.music-album').filter({hasText:'Essai navigateur'}).waitFor();
  await editSelected().click();
  assert.equal(await p.locator('.music-form').getByLabel('Artiste',{exact:true}).inputValue(),'audrey');
  await selectEditTrack(p,1);
  assert.equal(await p.getByLabel('Lien du clip YouTube').inputValue(),'https://www.youtube.com/watch?v=fakeclip123');
  await p.getByRole('button',{name:'Infos de la création',exact:true}).click();
  await p.locator('.music-form').getByLabel('Titre',{exact:true}).fill('Essai modifié');
  await p.locator('.music-form button[type=submit]').click();
  await p.locator('.music-album').filter({hasText:'Essai modifié'}).waitFor();
  assert.equal(await p.locator('.music-album').count(),2);
  assert.match(await p.locator('.music-album').first().innerText(),/Essai modifié/);
  assert.equal(await p.locator('.music-album').first().locator('.music-release').innerText(),'Audrey · 2026 · Single');
  const filter=p.getByRole('group',{name:'Filtrer par artiste'});
  await filter.getByRole('button',{name:'GG',exact:true}).click();
  assert.equal(await p.locator('.music-album').count(),0);
  await filter.getByRole('button',{name:'PhilD',exact:true}).click();
  assert.equal(await p.locator('.music-album').count(),1);
  await filter.getByRole('button',{name:'Audrey',exact:true}).click();
  assert.equal(await p.locator('.music-album').count(),1);
  await filter.getByRole('button',{name:'Tous',exact:true}).click();
  assert.equal(await p.locator('.music-album').count(),2);
  await openRelease(p,'Essai modifié');
  assert.equal(await p.locator('.music-detail.music-single>section').count(),2);
  assert.equal(await p.locator('.music-tracks,.music-albums').count(),0);
  await p.locator('.music-stage [data-m=stage-play]').click();
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>media.currentTime>0));
  assert.equal(await p.locator('.music-now span').innerText(),'Audrey');
  assert.equal(await p.locator('.music-lyrics div').innerText(),'Paroles de la piste A\nDeuxième ligne\n\nCouplet suivant');
  await p.locator('audio').evaluate(audio=>audio.dispatchEvent(new Event('ended')));
  await p.waitForFunction(()=>document.querySelector('.music-lyrics div')?.textContent==='Paroles de la piste B');
  assert.equal(await p.locator('.music-song-heading h3').innerText(),await p.locator('.music-now strong').innerText());
  async function checkModeIcons(page,mobile=false){
    const modes=page.getByRole('group',{name:'Mode de lecture'});
    const audio=modes.getByRole('button',{name:'Audio',exact:true});
    const clip=modes.getByRole('button',{name:'Clip vidéo',exact:true});
    assert.equal(await audio.getAttribute('title'),'Audio');
    assert.equal(await clip.getAttribute('title'),'Clip vidéo');
    const badge=page.locator('.music-tracks').getByRole('img',{name:'Clip disponible'});
    if(await badge.count()){
      assert.equal(await badge.first().locator('svg').innerHTML(),await clip.locator('svg').innerHTML());
      const position=await badge.first().evaluate(icon=>{
        const row=icon.closest('button');
        const rect=icon.getBoundingClientRect(),bounds=row.getBoundingClientRect();
        const duration=row.querySelector('.music-track-duration').getBoundingClientRect();
        return {offset:rect.x+rect.width/2-bounds.x-bounds.width/2,gap:duration.left-rect.right,
          vertical:Math.abs(rect.y+rect.height/2-duration.y-duration.height/2)};
      });
      assert.ok(position.gap>0&&position.vertical<2);
      if(!mobile)assert.ok(position.offset>0&&position.gap>=24&&position.gap<28);
    }
    const layout=await clip.evaluate(button=>{
      const background=getComputedStyle(button.closest('.music-page')).getPropertyValue('--music-active').trim();
      const heading=button.closest('.music-song-heading');
      const audio=heading.querySelector('[data-m=audio]');
      const rect=button.getBoundingClientRect();
      const title=heading.querySelector('h3').getBoundingClientRect();
      const active=getComputedStyle(button),inactive=getComputedStyle(audio);
      return {sameColor:background==='#754a2c'&&active.backgroundColor==='rgb(117, 74, 44)',
        cream:active.color,inactiveColor:inactive.color,transparent:inactive.backgroundColor,
        border:inactive.borderTopWidth,width:rect.width,height:heading.offsetHeight,
        aligned:Math.abs(rect.top+rect.height/2-title.top-title.height/2)<1};
    });
    assert.ok(layout.sameColor&&layout.aligned,JSON.stringify(layout));
    assert.equal(layout.cream,'rgb(255, 244, 226)');
    assert.equal(layout.inactiveColor,'rgb(117, 74, 44)');
    assert.equal(layout.transparent,'rgba(0, 0, 0, 0)');
    assert.equal(layout.border,'0px');
    assert.ok(layout.height<=41);
    assert.ok(layout.width>=(mobile?44:38));
  }
  const clipFrame=p.locator('.music-stage .music-youtube iframe');
  assert.equal(await p.locator('.music-mode [data-m=audio]').getAttribute('aria-pressed'),'true');
  assert.equal(await clipFrame.count(),0);
  await p.locator('.music-mode [data-m=clip]').click();
  await clipFrame.waitFor();
  await checkModeIcons(p);
  await p.locator('.music-player [data-m=play][data-state=pause]').waitFor();
  assert.equal(await p.locator('audio[src]').count(),0);
  const frame=await (await clipFrame.elementHandle()).contentFrame();
  await frame.evaluate(()=>document.dispatchEvent(new Event('simulate-block')));
  await p.locator('.music-clip-status').getByText('Touche Lecture dans la vidéo ou passe en Audio.',{exact:true}).waitFor();
  assert.equal(await clipFrame.getAttribute('referrerpolicy'),'strict-origin-when-cross-origin');
  assert.equal(new URL(await clipFrame.getAttribute('src')).searchParams.get('origin'),site);
  await frame.evaluate(()=>document.dispatchEvent(new Event('simulate-private')));
  await p.locator('.music-clip-status').getByText(/YouTube indique que ce clip est privé ou introuvable/).waitFor();
  await p.locator('.music-mode [data-m=audio]').click();
  await clipFrame.waitFor({state:'detached'});
  await p.waitForFunction(()=>document.querySelector('audio')?.currentTime>0);
  await p.locator('.music-mode [data-m=clip]').click();
  await p.locator('.music-player [data-m=play][data-state=pause]').waitFor();
  await p.locator('#globalNav').getByRole('button',{name:'Courses',exact:true}).click();
  await clipFrame.waitFor({state:'detached'});
  assert.equal(await p.locator('audio[src]').count(),0);
  await p.locator('#musicNavigation').click();
  await p.locator('.music-song-heading').waitFor();
  await back(p);
  await editSelected().click();
  await selectEditTrack(p,0);
  await p.locator('[data-file=video]').setInputFiles(clip);
  await p.getByRole('button',{name:'Retirer le clip'}).waitFor();
  await p.locator('.music-form button[type=submit]').click();
  await p.getByText('Album enregistré.',{exact:true}).waitFor();
  await openRelease(p,'Essai modifié');
  await p.locator('.music-player [data-m=previous]').click();
  await p.locator('.music-mode [data-m=clip]').waitFor();
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>media.currentTime>.2));
  await p.locator('.music-mode [data-m=clip]').click();
  await p.waitForFunction(()=>document.querySelector('.music-stage video')?.currentTime>.2);
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('audio')].every(media=>media.paused)),true);
  await p.getByRole('button',{name:'Mode cinéma',exact:true}).click();
  assert.equal(await p.locator('.music-cinema').count(),1);
  await p.getByRole('button',{name:'Mode normal',exact:true}).click();
  await p.getByRole('button',{name:'Plein écran',exact:true}).click();
  await p.waitForFunction(()=>Boolean(document.fullscreenElement)||Boolean(document.querySelector('.music-cinema')));
  await p.evaluate(()=>document.fullscreenElement&&document.exitFullscreen());
  await p.locator('.music-mode [data-m=audio]').click();
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>!media.paused));
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('video')].every(media=>media.paused)),true);
  await back(p);
  await editSelected().click();
  await selectEditTrack(p,0);
  await p.getByRole('button',{name:'Retirer le clip'}).click();
  await p.locator('.music-form button[type=submit]').click();
  await p.getByText('Album enregistré.',{exact:true}).waitFor();
  const mobile=await open('preview-owner',true);
  await mobile.page.getByRole('button',{name:/Ajouter une création/}).click();
  await checkSavePlacement(mobile.page);
  await mobile.page.locator('[data-file=tracks]').setInputFiles(files);
  await selectEditTrack(mobile.page,1);
  await mobile.page.locator('[data-field=lyrics]').fill('Brouillon mobile');
  await checkReturnToTracks(mobile.page,1,'Brouillon mobile');
  await mobile.page.getByRole('button',{name:'Abandonner le brouillon',exact:true}).click();
  await mobile.page.getByRole('button',{name:'Confirmer l’abandon',exact:true}).click();
  await mobile.page.locator('.music-album').filter({hasText:title}).waitFor();
  await checkTabAppearance(mobile.page,true);
  async function checkCoverActions(page){
    assert.equal(await page.locator('.music-heading-actions button').count(),1);
    const card=page.locator('.music-album-card').first();
    const layout=await card.evaluate(el=>{
      const cover=el.querySelector('.music-cover').getBoundingClientRect();
      const bottom=el.getBoundingClientRect().bottom;
      const actions=el.querySelector('.music-card-actions').getBoundingClientRect();
      const title=el.querySelector('strong');
      return {square:Math.abs(cover.width-cover.height)<1,inside:actions.top>=title.getBoundingClientRect().top-2&&
        actions.right<=cover.right&&Math.abs(actions.bottom-bottom)<1};
    });
    assert.ok(layout.square&&layout.inside,JSON.stringify(layout));
  }
  await checkCoverActions(p);
  await checkCoverActions(mobile.page);
  await openRelease(mobile.page,title);
  await checkMusicFonts(mobile.page);
  await checkMusicScroll(mobile.page);
  await back(mobile.page);
  await openRelease(mobile.page,'Essai modifié');
  assert.equal(await mobile.page.locator('.music-tracks').count(),0);
  await mobile.page.locator('.music-player [data-m=next]').click();
  assert.equal(await mobile.page.locator('.music-mode [data-m=audio]').getAttribute('aria-pressed'),'true');
  assert.equal(await mobile.page.locator('.music-stage .music-youtube iframe').count(),0);
  await mobile.page.locator('.music-mode [data-m=clip]').click();
  await mobile.page.locator('.music-stage .music-youtube iframe').waitFor();
  await checkModeIcons(mobile.page,true);
  await mobile.page.locator('.music-player [data-m=play][data-state=pause]').waitFor();
  assert.equal(await mobile.page.locator('audio[src]').count(),0);
  await mobile.page.locator('.music-player [data-m=previous]').click();
  assert.equal(await mobile.page.locator('.music-stage .music-youtube iframe').count(),0);
  await mobile.page.getByRole('button',{name:'Arrêter et masquer le lecteur'}).click();
  assert.equal(await mobile.page.locator('.music-player').isVisible(),false);
  await mobile.page.locator('.music-stage [data-m=stage-play]').click();
  assert.equal(await mobile.page.locator('.music-player').isVisible(),true);
  const mobileBar=mobile.page.locator('.music-player');
  const controlsFit=await mobileBar.evaluate(bar=>[...bar.querySelectorAll('button,input')].every(control=>{
    const rect=control.getBoundingClientRect(),player=bar.getBoundingClientRect();
    return rect.width>0&&rect.left>=player.left&&rect.right<=player.right;
  }));
  assert.ok(controlsFit);
  const volume=mobileBar.getByRole('slider',{name:'Volume'});
  await volume.press('ArrowLeft');
  assert.equal(await mobile.page.locator('audio').evaluate(audio=>audio.volume),.99);
  assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  await back(mobile.page);
  const unauthorized=await open('preview-guest',true);
  await unauthorized.page.getByText('Aucun album accessible.').waitFor();
  assert.equal(await unauthorized.page.locator('.music-album').count(),0);
  await editSelected().click();
  await p.locator('.music-form').getByLabel('Titre',{exact:true}).fill('Mise à jour entre appareils');
  await p.locator('.music-form').getByLabel('Autre membre').check();
  await p.locator('.music-form button[type=submit]').click();
  await p.locator('.music-album').filter({hasText:'Mise à jour entre appareils'}).waitFor();
  await mobile.page.locator('.music-album').filter({hasText:'Mise à jour entre appareils'}).waitFor({timeout:15000});
  await unauthorized.page.locator('.music-album').filter({hasText:'Mise à jour entre appareils'}).waitFor({timeout:15000});
  const guest=unauthorized.page;
  await openRelease(guest,'Mise à jour entre appareils');
  await guest.locator('.music-stage [data-m=stage-play]').click();
  await guest.waitForFunction(()=>[...document.querySelectorAll('audio')].some(media=>media.currentTime>0));
  const file=await guest.evaluate(()=>document.querySelector('audio[src]').getAttribute('src'));
  await editSelected().click();
  await p.locator('.music-form').getByLabel('Autre membre').uncheck();
  await p.locator('.music-form button[type=submit]').click();
  await guest.getByText('Aucun album accessible.').waitFor({timeout:15000});
  assert.equal(await guest.locator('audio[src]').count(),0);
  assert.equal(await guest.evaluate(async file=>(await fetch(file)).status,file),404);
  await editSelected().click();
  const editorForm=p.locator('.music-form');
  assert.ok(await editorForm.evaluate(form=>
    form.querySelector('.music-editor-actions').getBoundingClientRect().bottom<form.querySelector('[data-field=title]').getBoundingClientRect().top));
  await editorForm.getByLabel('Titre',{exact:true}).fill('Brouillon à ignorer');
  await editorForm.getByRole('button',{name:'Supprimer la création'}).click();
  await editorForm.getByRole('button',{name:'Confirmer la suppression'}).click();
  await p.getByText(/Création supprimée\./).waitFor();
  assert.equal(await p.locator('.music-album').filter({hasText:'Mise à jour entre appareils'}).count(),0);
  await p.locator('#settings').click();
  await p.getByRole('button',{name:'Musique · Créations supprimées',exact:true}).click();
  await p.getByRole('button',{name:'Restaurer Mise à jour entre appareils',exact:true}).click();
  await p.getByText('Création restaurée.',{exact:true}).waitFor();
  await p.locator('#dialog').getByRole('button',{name:'Fermer',exact:true}).click();
  await p.locator('.music-album').filter({hasText:'Mise à jour entre appareils'}).waitFor();
  assert.equal(await p.getByText('Brouillon à ignorer',{exact:true}).count(),0);
  await p.getByRole('button',{name:'Ajouter une création'}).click();
  await p.locator('.music-form').getByLabel('Titre',{exact:true}).fill('Album de vingt titres');
  const sample=(await readFile(files[0])).subarray(0,1536*1024);
  const bulk=Array.from({length:19},(_,i)=>({name:'Piste '+(i+1)+'.mp3',mimeType:'audio/mpeg',buffer:sample}));
  await p.locator('[data-file=tracks]').setInputFiles(bulk);
  await p.locator('[data-edit-select]').nth(18).waitFor({timeout:30000});
  const rows=p.locator('[data-edit-select]');
  assert.equal(await rows.count(),19);
  const titleField=p.locator('[data-track-edit] [data-field=title]');
  for(let i=0;i<19;i++){await selectEditTrack(p,i);await titleField.fill('Piste '+(i+1));}
  await p.setViewportSize({width:1440,height:690});
  const index=p.locator('.music-editor-index');
  for(const dark of [false,true]){
    await p.evaluate(dark=>window.BazarDisplayMode.set(dark),dark);
    for(const selector of ['.music-editor-index','.music-editor-body']){
      const panel=p.locator(selector);
      const scroll=await panel.evaluate(el=>{
        el.scrollTop=0;const r=el.getBoundingClientRect();
        return {x:r.right-(el.offsetWidth-el.clientWidth)/2,y:r.top+Math.min(el.clientHeight-20,20+(el.clientHeight-34)**2/el.scrollHeight/2),
          height:el.clientHeight,content:el.scrollHeight,gutter:el.offsetWidth-el.clientWidth,width:getComputedStyle(el).scrollbarWidth,colors:getComputedStyle(el).scrollbarColor};
      });
      assert.ok(scroll.height<scroll.content&&scroll.gutter>=10&&scroll.width==='auto'&&scroll.colors!=='auto',JSON.stringify(scroll));
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await p.mouse.move(scroll.x,scroll.y);await p.mouse.down();await p.mouse.move(scroll.x,scroll.y+90,{steps:5});await p.mouse.up();
      await p.waitForFunction(selector=>document.querySelector(selector).scrollTop>0,selector,{timeout:3500});
    }
  }
  await p.evaluate(()=>window.BazarDisplayMode.set(false));
  await selectEditTrack(p,9);
  await p.locator('[data-field=lyrics]').fill('Paroles protégées\nSecond vers');
  await p.getByLabel('Lien du clip YouTube').fill('https://youtu.be/fakeclip123');
  await p.getByRole('button',{name:'+ Titre',exact:true}).click();
  await p.getByLabel('Position du titre à insérer').selectOption('9');
  await p.getByRole('button',{name:'Insérer',exact:true}).click();
  await titleField.fill('Piste oubliée');
  await p.locator('[data-file=audio]').setInputFiles(files[1]);
  await p.locator('[data-edit-select][aria-pressed=true] [aria-label="Audio disponible"]').waitFor();
  assert.equal(await rows.count(),20);
  assert.equal(await rows.nth(9).locator('strong').innerText(),'Piste oubliée');
  await p.getByRole('button',{name:'Descendre le titre'}).click();
  assert.equal(await rows.nth(10).locator('strong').innerText(),'Piste oubliée');
  await p.getByRole('button',{name:'Monter le titre'}).click();
  assert.equal(await rows.nth(9).locator('strong').innerText(),'Piste oubliée');
  const dragRow=p.locator('[data-edit-row]').nth(9),targetRow=p.locator('[data-edit-row]').nth(11);
  await targetRow.scrollIntoViewIfNeeded();
  await dragRow.locator('.music-track-grip').dragTo(targetRow,{targetPosition:{x:45,y:3}});
  assert.equal(await rows.nth(10).locator('strong').innerText(),'Piste oubliée');
  await p.getByRole('button',{name:'Monter le titre'}).click();
  assert.equal(await rows.nth(9).locator('strong').innerText(),'Piste oubliée');
  await selectEditTrack(p,10);
  assert.equal(await titleField.inputValue(),'Piste 10');
  assert.equal(await p.locator('[data-field=lyrics]').inputValue(),'Paroles protégées\nSecond vers');
  assert.equal(await rows.nth(10).locator('[aria-label="Clip disponible"]').count(),1);
  await p.waitForTimeout(500);
  await p.reload();
  await p.locator('#musicNavigation').click();
  await p.locator('[data-edit-select]').nth(19).waitFor();
  assert.equal(await rows.nth(9).locator('strong').innerText(),'Piste oubliée');
  assert.equal(await p.locator('[data-field=lyrics]').inputValue(),'Paroles protégées\nSecond vers');
  await p.locator('.music-form button[type=submit]').click();
  const release=p.locator('.music-album').filter({hasText:'Album de vingt titres'});
  await release.waitFor({timeout:45000});
  await p.locator('.music-album-card').filter({hasText:'Album de vingt titres'}).locator('[data-m=edit]').click();
  await selectEditTrack(p,10);
  assert.equal(await p.locator('[data-field=lyrics]').inputValue(),'Paroles protégées\nSecond vers');
  assert.equal(await rows.nth(9).locator('strong').innerText(),'Piste oubliée');
  await p.getByRole('button',{name:'Monter le titre'}).click();
  await p.locator('.music-form button[type=submit]').click();
  await release.waitFor({timeout:15000});
  const mobileAlbum=mobile.page.locator('.music-album-card').filter({hasText:'Album de vingt titres'});
  await mobileAlbum.locator('[data-m=edit]').click({timeout:15000});
  await selectEditTrack(mobile.page,9);
  await mobile.page.getByRole('button',{name:'Descendre le titre'}).click();
  assert.equal(await mobile.page.locator('[data-edit-select]').nth(10).locator('strong').innerText(),'Piste 10');
  assert.equal(await mobile.page.locator('.music-editor-index-tools').isVisible(),true);
  assert.equal(await mobile.page.locator('.music-editor-body').isVisible(),true);
  assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await p.locator('.music-album-card').filter({hasText:'Album de vingt titres'}).locator('[data-m=edit]').click();
  await selectEditTrack(p,0);
  await p.getByRole('button',{name:'+ Titre',exact:true}).click();
  assert.equal(await p.getByLabel('Position du titre à insérer').inputValue(),'20');
  await p.getByRole('button',{name:'Insérer',exact:true}).click();
  assert.equal(await rows.nth(20).getAttribute('aria-pressed'),'true');
  await titleField.fill('Mon titre saisi');
  await p.getByLabel('Paroles',{exact:true}).fill('Paroles déjà renseignées');
  await p.getByLabel('Lien du clip YouTube').fill('https://youtu.be/fakeclip123');
  const filesFromPicker=async(page,filenames)=>{
    const chooser=page.waitForEvent('filechooser');
    await page.getByRole('button',{name:'Importer des MP3',exact:true}).click();
    await (await chooser).setFiles(filenames.map(name=>({name:name+'.mp3',mimeType:'audio/mpeg',buffer:sample})));
  };
  await filesFromPicker(p,['Nom différent du titre saisi','Titre de mon fichier']);
  await rows.nth(21).waitFor();
  assert.equal(await rows.nth(20).locator('strong').innerText(),'Mon titre saisi');
  assert.equal(await rows.nth(21).locator('strong').innerText(),'Titre de mon fichier');
  assert.equal(await p.locator('[data-field=lyrics]').inputValue(),'Paroles déjà renseignées');
  assert.equal(await p.getByLabel('Lien du clip YouTube').inputValue(),'https://youtu.be/fakeclip123');
  await filesFromPicker(p,['Encore un titre']);
  await rows.nth(22).waitFor();
  await p.getByRole('button',{name:'+ Titre',exact:true}).click();
  assert.equal(await p.getByLabel('Position du titre à insérer').inputValue(),'23');
  await p.getByRole('button',{name:'Insérer',exact:true}).click();
  await p.getByLabel('Ajouter un MP3',{exact:true}).setInputFiles({name:'Titre suggéré.mp3',mimeType:'audio/mpeg',buffer:sample});
  await p.getByLabel('Remplacer le MP3',{exact:true}).waitFor();
  assert.equal(await titleField.inputValue(),'Titre suggéré');
  await selectEditTrack(p,20);
  await p.getByLabel('Remplacer le MP3',{exact:true}).setInputFiles({name:'Nouvelle version.mp3',mimeType:'audio/mpeg',buffer:sample});
  await p.getByText('Nouvelle version.mp3',{exact:false}).waitFor();
  assert.equal(await titleField.inputValue(),'Mon titre saisi');
  assert.equal(await p.locator('[data-field=lyrics]').inputValue(),'Paroles déjà renseignées');
  assert.equal(await rows.count(),24);
  await p.locator('.music-form button[type=submit]').click();
  await p.locator('.music-edit').waitFor({state:'hidden',timeout:45000});
  await p.locator('.music-album-card').filter({hasText:'Album de vingt titres'}).locator('[data-m=edit]').click();
  await selectEditTrack(p,20);
  assert.equal(await titleField.inputValue(),'Mon titre saisi');
  assert.equal(await p.locator('[data-field=lyrics]').inputValue(),'Paroles déjà renseignées');
  assert.equal(await p.getByLabel('Lien du clip YouTube').inputValue(),'https://www.youtube.com/watch?v=fakeclip123');
  assert.deepEqual(await rows.locator('strong').allTextContents().then(t=>t.slice(-4)),
    ['Mon titre saisi','Titre de mon fichier','Encore un titre','Titre suggéré']);
  await filesFromPicker(mobile.page,['Ajout mobile']);
  const mobileRows=mobile.page.locator('[data-edit-select]');
  await mobileRows.nth(20).waitFor();
  assert.equal(await mobileRows.nth(20).locator('strong').innerText(),'Ajout mobile');
  assert.deepEqual([...errors,...mobile.errors,...unauthorized.errors],[]);
  console.log('Album privé, lecture persistante, navigation, import/édition, rechargement et mobile validés.');
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(directory,{force:true,recursive:true});
}
