import {collectMedia,maximumBytes,mimeFor,audioTitle,id3,releaseFormat,artistName,artistKey,libraryArtists} from './model.mjs?v=3';
import {player,escape as esc,time} from './player.mjs?v=7';
import {youtubeId,youtubeLink} from './youtube.mjs?v=3';
import {libraryMonitor} from './sync.mjs';
import {draftAccess} from './drafts.mjs';
import {coverThumbnails,makeCoverThumbnail} from './covers.mjs?v=1';

const modeIcons={
  audio:'<path d="M3 13v-2a9 9 0 0 1 18 0v2"/><rect x="3" y="12" width="4" height="7" rx="1.5"/><rect x="17" y="12" width="4" height="7" rx="1.5"/>',
  clip:'<rect x="2.5" y="6" width="12.5" height="12" rx="2"/><path d="m15 10 5.2-3a.8.8 0 0 1 1.3.7v8.6a.8.8 0 0 1-1.3.7L15 14"/>'
};
function modeIcon(mode){
  return '<svg class="music-mode-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+modeIcons[mode]+'</svg>';
}
function modeButton(mode,label){
  return '<button type="button" data-m="'+mode+'" aria-label="'+label+'" title="'+label+'">'+modeIcon(mode)+'</button>';
}

export function createMusic(service){
  const element=document.createElement('section'),bar=document.createElement('section');
  element.className='music-page';
  bar.className='music-player';bar.hidden=true;bar.setAttribute('aria-label','Lecteur musical');
  bar.innerHTML=`
    <div class="music-track-summary">
      <img class="music-mini" alt="" hidden>
      <div class="music-now"><strong></strong><span></span></div>
    </div>
    <div class="music-timeline">
      <div class="music-transport">
        <button type="button" data-m="shuffle" aria-label="Aléatoire"><span aria-hidden="true"></span></button>
        <button type="button" data-m="previous" aria-label="Précédent"><span aria-hidden="true"></span></button>
        <button type="button" data-m="play" data-state="play" aria-label="Lecture"><span aria-hidden="true"></span></button>
        <button type="button" data-m="next" aria-label="Suivant"><span aria-hidden="true"></span></button>
        <button type="button" data-m="repeat" aria-label="Boucle"><span aria-hidden="true"></span></button>
      </div>
      <div class="music-progress"><output></output><input type="range" min="0" max="0" value="0" step="0.1" data-control="seek" aria-label="Position de lecture"><output></output></div>
    </div>
    <div class="music-player-actions">
      <label class="music-volume"><span aria-hidden="true"></span><input type="range" min="0" max="1" value="1" step="0.01" data-control="volume" aria-label="Volume"></label>
      <button type="button" class="music-close" data-m="close" aria-label="Arrêter et masquer le lecteur"><span aria-hidden="true"></span></button>
    </div>
    <p class="music-play-error" role="status" hidden></p>`;
  document.body.append(bar);
  const knownCovers=new Map(),previews=new Map();
  let library,loadPromise,activeId,trackId,editor,editorKey,busy=false,cinema=false,visible=false,renderedTrack,viewedSong,viewedAlbum,draggingProgress=false,saveTimer,coverObserver,observedTrack,sessionVersion=0,connected=true;
  let playerClosed=false,listening=false,albumScroll=0;
  let draftWrites=Promise.resolve(),draftRevision=0,savedDraftRevision=0,draggedTrack=null;
  function stopPreviews(except){
    for(const media of element.querySelectorAll('.music-form audio'))if(media!==except)media.pause();
  }
  const playback=player(service,refreshPlayer,playError,()=>stopPreviews());
  element.addEventListener('play',event=>{
    if(event.target.matches('.music-form audio')){stopPreviews(event.target);playback.pauseForPreview();}
  },true);
  const monitor=service.version&&libraryMonitor({
    version:service.version,
    refresh:()=>load({silent:true}),
    onError:error=>{if(error.cause?.code==='42501')revokeLibrary(error.message);},
    isRelevant:()=>{
      const state=playback.state();
      return connected&&navigator.onLine&&!busy&&(visible&&!document.hidden||Boolean(state.track&&!state.paused));
    }
  });
  let selectedArtist='';
  const artists=()=>libraryArtists(library?.albums);
  const matchesArtist=album=>!selectedArtist||artistKey(artistName(album))===selectedArtist;
  const filteredAlbums=()=>library?.albums.filter(matchesArtist)||[];
  const active=()=>library?.albums.find(album=>album.id===activeId);
  const track=()=>active()?.tracks.find(row=>row.id===trackId);
  const query=selector=>element.querySelector(selector);
  function message(text){const status=query('.music-status');if(status)status.textContent=text;}
  function playError(text){const status=bar.querySelector('.music-play-error');status.hidden=!text;status.textContent=text;}
  function choice(key,pressed){bar.querySelector('[data-m="'+key+'"]').setAttribute('aria-pressed',String(pressed));}
  function refreshPlayer(){
    const state=playback.state();
    bar.hidden=playerClosed||!state.track;
    document.body.classList.toggle('music-player-on',!bar.hidden);
    if(!state.track){
      bar.querySelector('.music-now strong').textContent='';
      changeCover(bar.querySelector('.music-mini'),'');
      observedTrack=null;
      updateStage();
      return;
    }
    const playButton=bar.querySelector('[data-m=play]');
    const playLabel=state.paused?'Lecture':'Pause';
    playButton.dataset.state=state.pending?'loading':state.paused?'play':'pause';
    playButton.setAttribute('aria-label',state.pending?'Annuler le chargement':playLabel);
    bar.querySelector('.music-now strong').textContent=state.track.title;
    bar.querySelector('.music-now span').textContent=artistName(state.album);
    changeCover(bar.querySelector('.music-mini'),state.album.cover);
    choice('shuffle',state.shuffle);choice('repeat',state.repeat);
    const [elapsed,length]=bar.querySelectorAll('output');
    elapsed.textContent=time(state.position);length.textContent=time(state.duration);
    const progress=bar.querySelector('[data-control=seek]');
    if(!draggingProgress){progress.max=state.duration||0;progress.value=state.position;}
    bar.querySelector('[data-control=volume]').value=state.volume;
    const moved=observedTrack!==state.track.id;
    observedTrack=state.track.id;
    if(moved&&listening&&activeId===state.album.id){activeId=state.album.id;trackId=state.track.id;}
    if(visible&&listening&&activeId===state.album.id&&viewedSong!==state.track.id){
      draw();
    }else{
      updateStage();
    }
  }
  function originalCoverUrl(path){
    if(!knownCovers.has(path)){
      const url=service.url(path).catch(error=>{knownCovers.delete(path);throw error;});
      knownCovers.set(path,url);
      setTimeout(()=>{if(knownCovers.get(path)===url)knownCovers.delete(path);},90*1000);
    }
    return knownCovers.get(path);
  }
  const thumbnails=coverThumbnails({originalUrl:originalCoverUrl,remoteUrl:service.thumbnailUrl,storeRemote:service.storeThumbnail});
  function changeCover(img,path,thumbnail=false){
    if(!img||img.dataset.path===(path||''))return Promise.resolve();
    img.dataset.path=path||'';
    img.hidden=true;img.removeAttribute('src');
    if(!path)return Promise.resolve();
    return (thumbnail?thumbnails.url(path):originalCoverUrl(path)).then(url=>{if(img.dataset.path===path){img.src=url;img.hidden=false;}},()=>{if(img.dataset.path===path)img.dataset.path='';});
  }
  let coverGeneration=0;
  function covers(){
    coverObserver?.disconnect();
    const generation=++coverGeneration;
    const strip=query('.music-albums'),pending=new Set(library?.albums.map(album=>album.cover).filter(Boolean));
    let idleScheduled=false;
    const idle=callback=>window.requestIdleCallback?requestIdleCallback(callback,{timeout:1500}):setTimeout(callback,700);
    function backfill(){
      if(idleScheduled||!pending.size||navigator.connection?.saveData)return;
      idleScheduled=true;
      idle(async()=>{
        idleScheduled=false;
        if(generation!==coverGeneration||!visible||!strip.isConnected||document.hidden)return;
        const next=pending.values().next().value;
        if(!next)return;
        pending.delete(next);
        await thumbnails.url(next).catch(()=>{});
        backfill();
      });
    }
    coverObserver=new IntersectionObserver(entries=>{
      const visible=[];
      for(const entry of entries)if(entry.isIntersecting){
        const cover=entry.target.querySelector('img[data-cover]');
        if(cover){
          pending.delete(cover.dataset.cover);
          visible.push(changeCover(cover,cover.dataset.cover,true));
        }
        coverObserver.unobserve(entry.target);
      }
      void Promise.all(visible).then(backfill);
    },{root:strip,rootMargin:'0px 100px'});
    for(const cover of strip.querySelectorAll('img[data-cover]'))coverObserver.observe(cover.parentElement);
    if(!strip.querySelector('img[data-cover]'))backfill();
  }
  function moveVideo(){if(playback.video.parentElement!==playback.dock)playback.dock.append(playback.video);}
  function updateStage(){
    const container=query('.music-stage');
    if(!listening||!container||!track()||!visible)return;
    const state=playback.state(),clip=state.track?.id===trackId&&state.mode==='clip';
    const youtube=clip&&Boolean(state.track.youtubeId);
    const mode=youtube?'youtube':clip?'clip':'audio';
    if(renderedTrack!==trackId||container.dataset.mode!==mode){
      renderedTrack=trackId;container.dataset.mode=mode;
      moveVideo();
      container.innerHTML=youtube?'<button type="button" class="music-stage-play" data-m="stage-play" aria-label="Lire le clip vidéo">▶</button><p class="music-clip-status" role="status" hidden></p>':clip?'<button type="button" class="music-stage-play" data-m="stage-play" aria-label="Lecture">▶</button><div class="music-stage-tools"><button type="button" data-m="cinema">Mode cinéma</button><button type="button" data-m="fullscreen">Plein écran</button></div>':
        '<img alt="" hidden><span class="music-cover-mark" aria-hidden="true">♫</span><button type="button" class="music-stage-play" data-m="stage-play" aria-label="Lire le morceau">▶</button>';
      if(youtube)container.prepend(playback.youtube.element);
      else if(clip)container.prepend(playback.video);
      else changeCover(container.querySelector('img'),active()?.cover);
      query('.music-mode')?.querySelector('[data-m=audio]')?.setAttribute('aria-pressed',String(!clip));
      query('.music-mode')?.querySelector('[data-m=clip]')?.setAttribute('aria-pressed',String(clip));
    }
    const clipStatus=container.querySelector('.music-clip-status');
    if(clipStatus){
      const error=playback.youtube.failure;
      if(clipStatus.textContent!==error)clipStatus.textContent=error;
      clipStatus.hidden=!error;
    }
    const overlay=container.querySelector('.music-stage-play');
    if(overlay){
      overlay.hidden=youtube&&playback.youtube.loaded&&!playback.youtube.canRetry;
      const paused=state.track?.id!==trackId||state.paused;
      overlay.textContent=paused?'▶':'Ⅱ';
      overlay.setAttribute('aria-label',youtube?'Lire le clip vidéo':paused?'Lire le morceau':'Pause');
    }
    element.classList.toggle('music-cinema',cinema&&clip);
  }
  function iconButton(action,label,albumId){
    return '<button type="button" class="music-icon-button" data-m="'+esc(action)+'"'+
      (albumId?' data-action-album="'+esc(albumId)+'"':'')+' title="'+esc(label)+'" aria-label="'+esc(label)+'"><span aria-hidden="true"></span></button>';
  }
  function albumTile(album){
    const cover=album.cover?'<img alt="" data-cover="'+esc(album.cover)+'" hidden>':'';
    const format=releaseFormat(album)==='single'?'Single':'Album';
    const year=album.release?.match(/^\d{4}(?=-)/)?.[0];
    const details=[artistName(album),year,format].filter(Boolean).join(' · ');
    return '<div class="music-album-card"><button type="button" class="music-album" data-album="'+esc(album.id)+'" aria-pressed="'+(album.id===activeId)+'"><span class="music-cover"><span aria-hidden="true">♫</span>'+cover+'</span><strong>'+esc(album.title)+'</strong><span class="music-release">'+esc(details)+'</span></button>'+
      '<div class="music-card-actions">'+(album.editable?iconButton('edit','Modifier la création : '+album.title,album.id):'')+
      iconButton('export','Exporter l’album : '+album.title,album.id)+'</div></div>';
  }
  function libraryView(){
    const filters=library?'<div class="music-artists" role="group" aria-label="Filtrer par artiste">'+
      [['','Tous'],...artists()].map(([key,name])=>'<button type="button" data-artist-filter="'+esc(key)+'" aria-pressed="'+(key===selectedArtist)+'">'+esc(name)+'</button>').join('')+'</div>':'';
    return '<div class="music-heading"><h2>Notre musique</h2>'+filters+
      (library?.manage?'<div class="music-heading-actions">'+
        (editor?.paused?'<button type="button" data-m="resume-draft">Reprendre le brouillon</button>':'')+
        iconButton('add','Ajouter une création')+'</div>':'')+'</div>'+
      '<p class="music-status" role="status"></p><div class="music-albums" aria-label="Créations musicales du foyer">'+filteredAlbums().map(albumTile).join('')+'</div>';
  }
  function listeningView(album,song){
    const header='<div class="music-listen-heading"><button type="button" class="music-back" data-m="library" aria-label="Revenir à Notre musique"><span aria-hidden="true">‹</span> Notre musique</button>'+
      (album.title!==song?.title?'<h2>'+esc(album.title)+'</h2>':'')+'</div><p class="music-status" role="status"></p>';
    if(!song)return header+'<p>Aucun titre dans cet album.</p>';
    const single=releaseFormat(album)==='single';
    const tracks=single?'':'<ol class="music-tracks" aria-label="Chansons" tabindex="0">'+album.tracks.map((entry,i)=>
      '<li><button type="button" data-track="'+esc(entry.id)+'" aria-pressed="'+(entry.id===trackId)+'"><span>'+(i+1)+'.</span><strong>'+esc(entry.title)+'</strong><span class="music-track-duration">'+
      ((entry.video||entry.youtubeId)?'<span class="music-track-clip" role="img" aria-label="Clip disponible" title="Clip disponible">'+modeIcon('clip')+'</span>':'')+time(entry.duration)+'</span></button></li>').join('')+'</ol>';
    const modes=song.video||song.youtubeId?'<div class="music-mode" role="group" aria-label="Mode de lecture">'+modeButton('audio','Audio')+modeButton('clip','Clip vidéo')+'</div>':'';
    return header+'<div class="music-detail'+(single?' music-single':'')+'">'+tracks+
      '<section class="music-central"><div class="music-song-heading"><h3>'+esc(song.title)+'</h3>'+modes+'</div><div class="music-stage-frame"><div class="music-stage"></div></div></section>'+
      '<section class="music-lyrics"><h3>Paroles</h3><div tabindex="0">'+esc(song.lyrics||'Aucune parole renseignée.')+'</div></section></div>';
  }
  function draw(){
    if(!visible)return;
    const previousTiles=query('.music-albums');
    if(previousTiles)albumScroll=previousTiles.scrollLeft;
    const previousList=query('.music-tracks'),trackScroll=previousList?.scrollTop||0;
    const lyricsScroll=query('.music-lyrics div')?.scrollTop||0;
    const focusTrack=previousList?.contains(document.activeElement)&&document.activeElement?.dataset.track;
    const previousAlbum=viewedAlbum,previousSong=viewedSong;
    playback.suspendYouTube();moveVideo();renderedTrack=null;
    const album=active(),playing=playback.state();
    if(listening&&album&&album.id===playing.album?.id&&album.tracks.some(entry=>entry.id===playing.track?.id)){
      trackId=playing.track.id;
    }
    const song=listening?track():undefined;
    viewedSong=song?.id;viewedAlbum=listening?album?.id:undefined;
    element.innerHTML=(listening&&album?listeningView(album,song):libraryView())+
      '<div class="music-edit" hidden></div><div class="music-export" hidden></div>';
    const tiles=query('.music-albums');
    if(tiles)tiles.scrollLeft=albumScroll;
    const list=query('.music-tracks'),lyrics=query('.music-lyrics div');
    if(list&&previousAlbum===viewedAlbum){
      list.scrollTop=trackScroll;
      if(focusTrack)list.querySelector('[data-track="'+CSS.escape(focusTrack)+'"]')?.focus({preventScroll:true});
    }
    const selected=list?.querySelector('[aria-pressed=true]');
    if(selected&&previousSong!==viewedSong&&list.scrollHeight>list.clientHeight){
      const bounds=list.getBoundingClientRect(),row=selected.getBoundingClientRect();
      list.scrollTop+=row.top<bounds.top?row.top-bounds.top:Math.max(0,row.bottom-bounds.bottom);
    }
    if(lyrics&&previousSong===viewedSong)lyrics.scrollTop=lyricsScroll;
    if(tiles)covers();else {coverGeneration++;coverObserver?.disconnect();}
    updateStage();drawEditor();
    if(!library&&!loadPromise)message('Ouverture de la discothèque…');
    if(library&&!filteredAlbums().length)message(selectedArtist?'Aucune création pour cet artiste.':'Aucun album accessible.');
  }
  function revokeLibrary(text){
    if(!library&&!editor)return;
    void discard();
    library=null;thumbnails.configure(null);knownCovers.clear();playback.select(null,null);draw();
    message(text);
  }
  function acceptLibrary(result){
    if(library&&library.account!==result.account){
      clearTimeout(saveTimer);editor=null;
      for(const url of previews.values())URL.revokeObjectURL(url);
      previews.clear();playback.select(null,null);activeId=null;trackId=null;
    }
    const changed=!library||result.version!==library.version;
    if(changed)knownCovers.clear();
    library=result;
    thumbnails.configure(result.account,result.albums.map(album=>album.cover).filter(Boolean));
    monitor?.accept(result.version);
    editorKey='musique:'+result.account;
    const playing=playback.state(),album=library.albums.find(entry=>entry.id===playing.album?.id);
    const updated=album?.tracks.find(entry=>entry.id===playing.track?.id);
    if(playing.track){
      if(!updated){playback.select(null,null);playError('');}
      else playback.refresh(album,updated);
    }
    const previous=activeId;
    if(selectedArtist&&!artists().has(selectedArtist))selectedArtist='';
    if(listening&&!active()){listening=false;playback.setPageVisible(false);}
    if(!active()||!listening&&!matchesArtist(active()))activeId=filteredAlbums()[0]?.id;
    if(previous!==activeId||!track())trackId=active()?.tracks[0]?.id;
    if(listening&&!playerClosed&&!playback.state().track&&track())playback.select(active(),track());
    const latest=editor&&[...library.albums,...(library.archived||[])].find(a=>a.id===editor.album.id&&a.editable);
    if(editor&&(!library.manage||editor.album.revision&&!latest)){
      void discard();
      draw();
      message('Tu n’as plus accès à l’édition de cet album.');
    }else if(!editor||changed&&!query('.music-form')){
      if(changed)draw();
    }else if(editor.album.revision&&latest.revision!==editor.album.revision){
      message('Cet album a changé sur un autre appareil. Ton brouillon est conservé.');
    }
  }
  async function load({silent=false}={}){
    if(loadPromise)return loadPromise;
    const generation=sessionVersion;
    loadPromise=Promise.resolve().then(async()=>{
      try{
        const result=await service.list();
        if(generation!==sessionVersion||!connected)return;
        acceptLibrary(result);
        if(!editor&&library.manage){
          try{
            const saved=await draftAccess(editorKey,'get');
            if(saved&&generation===sessionVersion&&connected&&!editor){
              const albums=[...library.albums,...(library.archived||[])];
              if(!saved.album.revision||albums.some(album=>album.id===saved.album.id&&album.editable)){
                editor=saved;savedDraftRevision=draftRevision;
                if(editor.paused)draw();else drawEditor();
              }else await draftAccess(editorKey,'delete');
            }
          }catch{message('La reprise des brouillons est indisponible sur cet appareil.');}
        }
      }catch(error){
        if(generation!==sessionVersion)return;
        if(error.cause?.code==='42501'){
          revokeLibrary(error.message);
        }
        if(!silent||!library){
          message(error.message);
          const retry=document.createElement('button');retry.type='button';retry.dataset.m='reload';retry.textContent='Réessayer';
          query('.music-status')?.append(' ',retry);
        }
      }finally{loadPromise=null;}
    });
    return loadPromise;
  }
  function guardUnsavedDraft(event){
    event.preventDefault();
    event.returnValue='';
  }
  function updateDraftGuard(){
    if(editor&&(busy||draftRevision!==savedDraftRevision))window.addEventListener('beforeunload',guardUnsavedDraft);
    else window.removeEventListener('beforeunload',guardUnsavedDraft);
  }
  function setEditorBusy(value){
    busy=value;
    updateDraftGuard();
  }
  function persist(){
    if(!editorKey||!editor)return Promise.resolve(false);
    clearTimeout(saveTimer);
    const draft=editor,key=editorKey,version=draftRevision,snapshot=structuredClone(draft);
    draftWrites=draftWrites.then(async()=>{
      try{
        await draftAccess(key,'put',snapshot);
        if(editor===draft){
          savedDraftRevision=version;
          updateDraftGuard();
        }
        return true;
      }catch{
        const warning='Brouillon non sauvegardé sur cet appareil. Garde cette page ouverte et réessaie d’enregistrer.';
        const status=query('.music-upload');
        if(editor===draft&&status)status.textContent=warning;
        return false;
      }
    });
    return draftWrites;
  }
  function later(){
    draftRevision++;
    updateDraftGuard();
    clearTimeout(saveTimer);
    saveTimer=setTimeout(()=>void persist(),250);
  }
  function stage(file,kind,draft){
    if(editor!==draft)throw Error('Édition interrompue.');
    const type=mimeFor(file,kind);
    const url=URL.createObjectURL(file),ext={ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','audio/mpeg':'mp3','video/mp4':'mp4'}[type];
    const path=library.household+'/'+editor.album.id+'/'+library.user+'/'+crypto.randomUUID()+'.'+ext;
    editor.files[path]={file:file.slice(0,file.size,type),name:file.name};
    previews.set(path,url);
    return path;
  }
  function dropPreview(path){if(!path||collectMedia(editor.album).includes(path))return;delete editor.files[path];if(previews.has(path)){URL.revokeObjectURL(previews.get(path));previews.delete(path);}}
  function localPreview(path){
    if(!editor.files[path])return '';
    if(!previews.has(path))previews.set(path,URL.createObjectURL(editor.files[path].file));
    return previews.get(path);
  }
  async function durationOf(file,kind='audio'){
    const url=URL.createObjectURL(file),media=document.createElement(kind);
    try{return await new Promise(resolve=>{
      const timer=setTimeout(()=>resolve(null),5000);
      function end(value){clearTimeout(timer);resolve(value);}
      media.onloadedmetadata=()=>end(Number.isFinite(media.duration)?media.duration:null);
      media.onerror=()=>end(null);media.preload='metadata';media.src=url;
    });}finally{media.removeAttribute('src');media.load();URL.revokeObjectURL(url);}
  }
  async function addTracks(files,draft){
    const read=async file=>{
      try{
        mimeFor(file,'audio');
        const duration=await durationOf(file);
        if(!duration)throw new Error('MP3 illisible.');
        const guessed=audioTitle(file.name),tags=id3(await file.slice(0,1024*1024).arrayBuffer());
        return {id:crypto.randomUUID(),title:(tags.title||guessed.suggestion||file.name.replace(/\.mp3$/i,'')).slice(0,160),order:tags.order??guessed.order,audio:stage(file,'audio',draft),duration,lyrics:'',video:null};
      }catch(error){return {error:file.name+' · '+error.message};}
    };
    const items=[];
    for(let i=0;i<files.length&&editor===draft;i+=4)items.push(...await Promise.all(files.slice(i,i+4).map(read)));
    if(editor!==draft)return;
    const rejected=items.filter(item=>item.error);
    if(rejected.length)query('.music-upload').textContent=rejected.map(item=>item.error).join(' · ');
    const accepted=items.filter(item=>!item.error).sort((a,b)=>(a.order??Infinity)-(b.order??Infinity));
    editor.album.tracks.push(...accepted);
    if(accepted.length)editor.selectedTrack=accepted[0].id;
  }
  function trackStatus(track){
    const indicator=(symbol,label,present)=>'<span class="music-track-indicator" role="img" data-present="'+Boolean(present)+'" title="'+label+(present?' disponible':' manquant')+'" aria-label="'+label+(present?' disponible':' manquant')+'">'+symbol+'</span>';
    return indicator('♫','Audio',track.audio)+indicator('≡','Paroles',track.lyrics?.trim())+
      indicator(modeIcon('clip'),'Clip',track.video||youtubeId(track.youtubeUrl)||track.youtubeUrl===undefined&&track.youtubeId);
  }
  function trackIndex(tracks){
    return tracks.map((track,index)=>'<li data-edit-row="'+esc(track.id)+'">'+
      '<span class="music-track-grip" draggable="true" aria-hidden="true" title="Glisser pour déplacer">⋮⋮</span>'+
      '<button type="button" data-edit-select="'+esc(track.id)+'" aria-pressed="'+(track.id===editor.selectedTrack)+'">'+
      '<span class="music-track-position">'+(index+1)+'.</span><strong>'+esc(track.title||'Titre sans nom')+'</strong>'+
      '<span class="music-track-time">'+(track.duration?time(track.duration):'—')+'</span>'+
      '<span class="music-track-indicators">'+trackStatus(track)+'</span></button></li>').join('');
  }
  function chooseTrack(id,focus=true){
    editor.selectedTrack=id;
    editor.insertionOpen=false;
    drawEditor({resetBody:true});
    if(id&&focus)query('[data-edit-select="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
    if(!id&&focus)query('[data-m=edit-album]')?.focus({preventScroll:true});
    later();
  }
  function moveEditorTrack(id,to,control){
    const tracks=editor.album.tracks,from=tracks.findIndex(track=>track.id===id);
    if(from<0||to<0||to>=tracks.length||from===to)return;
    const [track]=tracks.splice(from,1);tracks.splice(to,0,track);
    drawEditor();
    const row=query('[data-edit-select="'+CSS.escape(id)+'"]');
    row?.scrollIntoView({block:'nearest'});
    (control&&query('[data-m="'+control+'"]:not(:disabled)')||row)?.focus({preventScroll:true});
    later();
  }
  function clearTrackDrag(){
    query('.music-editor-index [data-drop-side]')?.removeAttribute('data-drop-side');
    draggedTrack=null;
  }
  function drawEditor({resetBody=false}={}){
    const area=query('.music-edit');if(!area)return;
    area.hidden=!editor||Boolean(editor.paused);
    if(area.hidden){area.innerHTML='';return;}
    const scroll=resetBody?0:area.querySelector('.music-editor-body')?.scrollTop||0;
    const listScroll=area.querySelector('.music-editor-index')?.scrollTop||0;
    const warning=area.querySelector('.music-upload')?.textContent||'';
    const {album,files}=editor;
    if(album.revision===0){
      const albums=query('.music-albums');
      if(area.nextElementSibling!==albums)albums.before(area);
    }else{
      const exportArea=query('.music-export');
      if(area.nextElementSibling!==exportArea)exportArea.before(area);
    }
    const options=new Map(artists());
    const currentArtist=artistName(album),currentKey=artistKey(currentArtist);
    if(!editor.newArtist&&!options.has(currentKey))options.set(currentKey,currentArtist);
    const artistChoices=[...options].map(([key,name])=>'<option value="'+esc(key)+'" '+(!editor.newArtist&&key===currentKey?'selected':'')+'>'+esc(name)+'</option>').join('');
    const fileName=path=>files[path]?esc(files[path].name):'';
    const trackEdit=(entry,index)=>'<fieldset data-track-edit="'+esc(entry.id)+'"><legend>Titre '+(index+1)+'</legend><div class="music-track-form-columns"><div class="music-track-info"><div class="music-fields">'+
      '<label>Nom du titre<input data-field="title" value="'+esc(entry.title)+'" maxlength="160" required></label>'+
      '<button type="button" data-m="up" '+(!index?'disabled':'')+' aria-label="Monter le titre">↑</button><button type="button" data-m="down" '+(index===album.tracks.length-1?'disabled':'')+' aria-label="Descendre le titre">↓</button><button type="button" data-m="remove-track">Retirer</button></div>'+
      '<div class="music-fields"><label>'+(entry.audio?'Remplacer le MP3':'Ajouter un MP3')+'<input type="file" data-file="audio" accept=".mp3,audio/mpeg"></label><span>'+fileName(entry.audio)+' · '+time(entry.duration)+'</span>'+
      (files[entry.audio]?'<audio controls preload="none" src="'+esc(localPreview(entry.audio))+'"></audio>':'')+'</div>'+
      '<div class="music-fields"><label>'+(entry.video?'Remplacer le clip':'Ajouter un clip')+'<input type="file" data-file="video" accept=".mp4,video/mp4"></label>'+
      (entry.video?'<span>'+fileName(entry.video)+'</span><button type="button" data-m="remove-video">Retirer le clip</button>':'')+'</div>'+
      '<label>Lien du clip YouTube<input data-field="youtubeUrl" type="url" inputmode="url" value="'+esc(entry.youtubeUrl??youtubeLink(entry.youtubeId))+'" placeholder="https://youtu.be/…" maxlength="500"></label>'+
      '</div><div class="music-track-lyrics-edit"><label>Paroles<textarea data-field="lyrics" rows="3">'+esc(entry.lyrics)+'</textarea></label><label>Importer les paroles (texte UTF-8)<input type="file" data-file="lyrics" accept=".txt,text/plain"></label></div></div></fieldset>';
    const selected=album.tracks.find(track=>track.id===editor.selectedTrack);
    const positions=album.tracks.map((track,index)=>'<option value="'+index+'" '+(track.id===selected?.id?'selected':'')+'>Avant '+(index+1)+' · '+esc(track.title||'Titre sans nom')+'</option>').join('');
    const insertion=editor.insertionOpen?'<div class="music-insert-controls">'+
      '<select aria-label="Position du titre à insérer" data-insert-position>'+positions+
      '<option value="'+album.tracks.length+'" '+(!selected?'selected':'')+'>À la fin</option></select>'+
      '<button type="button" data-m="insert-track">Insérer</button></div>':'';
    const indexPanel='<aside class="music-editor-sidebar" aria-label="Titres de la création">'+
      '<div class="music-editor-index-tools"><button type="button" data-m="edit-album" aria-pressed="'+!selected+'">Infos de la création</button>'+
      '<button type="button" data-m="toggle-insert" aria-expanded="'+Boolean(editor.insertionOpen)+'">+ Titre</button></div>'+insertion+
      '<ol class="music-editor-index" aria-label="Liste des titres">'+trackIndex(album.tracks)+'</ol></aside>';
    area.innerHTML='<form class="music-form" novalidate><div class="music-editor-toolbar"><h3>'+(album.revision?'Modifier la création':'Ajouter une création')+'</h3>'+
      '<div class="music-fields music-editor-actions"><button type="button" data-m="pause-draft">Retour à la liste</button>'+
      '<button type="button" data-m="discard">Abandonner le brouillon</button>'+
      (album.revision?'<button type="button" data-m="archive">Supprimer la création</button>':'')+
      '<button class="primary" type="submit">Enregistrer</button></div><p role="status" class="music-upload"></p></div>'+
      '<div class="music-editor-workspace">'+indexPanel+'<div class="music-editor-body" role="region" aria-label="Fiche à modifier" tabindex="0">'+(selected?
        trackEdit(selected,album.tracks.indexOf(selected)):'<div class="music-fields">'+
      '<label>Titre<input data-field="title" value="'+esc(album.title)+'" maxlength="160" required></label>'+
      '<label>Date de sortie<input type="date" data-field="release" value="'+esc(album.release)+'"></label>'+
      '<label>Type de sortie<select data-field="format"><option value="album" '+(releaseFormat(album)==='album'?'selected':'')+'>Album</option><option value="single" '+(releaseFormat(album)==='single'?'selected':'')+'>Single</option></select></label>'+
      '<label>Artiste<select aria-label="Artiste" data-artist-choice>'+artistChoices+'<option value="" '+(editor.newArtist?'selected':'')+'>Nouvel artiste…</option></select></label>'+
      (editor.newArtist?'<label>Nom du nouvel artiste<input data-field="artist" value="'+esc(album.artist)+'" maxlength="80" required></label>':'')+
      '<label>Visibilité<select data-field="private"><option value="no" '+(!album.private?'selected':'')+'>Public (dans le foyer)</option><option value="yes" '+(album.private?'selected':'')+'>Privé</option></select></label>'+
      '<label>Pochette<input type="file" data-file="cover" accept=".jpg,.jpeg,.png,.webp"></label>'+
      (files[album.cover]?'<img class="music-editor-cover" src="'+esc(localPreview(album.cover))+'" alt="Aperçu de la pochette">':'')+'</div>'+
      (album.private&&!library.sharedHousehold?'<fieldset><legend>Comptes autorisés</legend>'+library.members.filter(member=>member.id!==library.user).map(member=>'<label class="music-account"><input type="checkbox" data-member="'+esc(member.id)+'" '+(album.access.includes(member.id)?'checked':'')+'> '+esc(member.label)+'</label>').join('')+'</fieldset>':'')+
      '<div class="music-fields"><label>Importer des MP3<input type="file" data-file="tracks" multiple accept=".mp3,audio/mpeg"></label></div>')+'</div></div></form>';
    query('.music-form').inert=busy;
    query('.music-editor-body').scrollTop=scroll;
    query('.music-editor-index').scrollTop=listScroll;
    query('.music-upload').textContent=warning;
  }
  async function startEditor(album){
    if(busy)return;
    if(editor){
      if(editor.paused){
        if(album?.id===editor.album.id||!album&&!editor.album.revision)resumeDraft();
        else{
          message('Un brouillon est en attente. Reprends-le avant de modifier une autre création.');
          query('[data-m=resume-draft]')?.focus();
        }
      }else query('.music-edit')?.scrollIntoView();
      return;
    }
    editor={album:album?{...structuredClone(album),mutation:crypto.randomUUID()}:{id:crypto.randomUUID(),mutation:crypto.randomUUID(),revision:0,title:'',release:'',format:'album',artist:artists().get(selectedArtist)||'PhilD',private:true,access:[],tracks:[],cover:null,archived:false},files:{}};
    savedDraftRevision=draftRevision;
    drawEditor();
    element.closest('#main').scrollTop=0;
    await persist();
  }
  async function pauseDraft(){
    if(!editor||editor.paused||busy)return;
    const draft=editor,form=query('.music-form');
    setEditorBusy(true);form.inert=true;
    draft.paused=true;draftRevision++;
    const saved=await persist();
    if(editor!==draft){setEditorBusy(false);return;}
    if(!saved){
      draft.paused=false;
      setEditorBusy(false);form.inert=false;
      query('[data-m=pause-draft]')?.focus();
      return;
    }
    setEditorBusy(false);
    clearTrackDrag();
    draw();
    query('[data-m=resume-draft]')?.focus({preventScroll:true});
  }
  function resumeDraft(){
    if(!editor?.paused||busy)return;
    editor.paused=false;
    draw();
    const selected=query('[data-edit-select][aria-pressed=true]');
    selected?.scrollIntoView({block:'nearest'});
    query('.music-form [data-field=title]')?.focus({preventScroll:true});
    later();
  }
  async function discard(){
    clearTimeout(saveTimer);
    const key=editorKey;
    editor=null;updateDraftGuard();clearTrackDrag();for(const url of previews.values())URL.revokeObjectURL(url);previews.clear();
    await draftWrites;
    await draftAccess(key,'delete').catch(()=>{});
    drawEditor();
  }
  function download(value,name){
    const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),link=document.createElement('a');
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function exportAlbum(album){
    const area=query('.music-export');area.hidden=false;
    area.innerHTML='<h3>Exporter '+esc(album.title)+'</h3><button type="button" data-m="manifest" data-action-album="'+esc(album.id)+'">Métadonnées, ordre et droits (JSON)</button> '+
      collectMedia(album).map((path,i)=>'<button type="button" data-download="'+esc(path)+'">'+esc(path===album.cover?'Pochette':album.tracks.find(row=>[row.audio,row.video].includes(path))?.title+(path.endsWith('.mp4')?' · Clip':' · MP3'))+'</button>').join(' ')+' <button type="button" data-m="close-export">Fermer</button>';
  }
  async function save(archive=false){
    if(busy||!editor)return;
    const upload=query('.music-upload');
    const source=archive?library?.albums.find(album=>album.id===editor.album.id&&album.editable):editor.album;
    if(!source){
      upload.textContent='Cette création n’est plus disponible.';
      return;
    }
    setEditorBusy(true);query('.music-form').inert=true;
    const name=(source.artist??'PhilD').normalize('NFC').trim().replace(/\s+/g,' ');
    // A recoverable deletion must keep the saved media and metadata, even if the draft has changed.
    const album=archive?{...source,revision:editor.album.revision,mutation:editor.archiveMutation??=crypto.randomUUID(),archived:true}:
      {...source,title:source.title.trim(),artist:artists().get(artistKey(name))||name,archived:false};
    if(!archive){
      const invalid=album.tracks.find(track=>track.youtubeUrl?.trim()&&!youtubeId(track.youtubeUrl));
      if(invalid){
        setEditorBusy(false);chooseTrack(invalid.id,false);
        query('.music-upload').textContent='Vérifie le lien YouTube de « '+invalid.title+' ».';
        query('[data-field=youtubeUrl]')?.focus();return;
      }
      album.tracks=album.tracks.map(({youtubeUrl,...track})=>({...track,
        youtubeId:youtubeUrl===undefined?track.youtubeId??null:youtubeId(youtubeUrl)}));
    }
    if(!album.artist){
      setEditorBusy(false);chooseTrack(null,false);
      query('.music-upload').textContent='Renseigne le nom de l’artiste.';
      query('[data-field=artist]')?.focus();return;
    }
    const incomplete=album.tracks.find(item=>!item.title.trim()||!item.audio);
    if(!album.title||(!archive&&(!album.tracks.length||incomplete))){
      setEditorBusy(false);chooseTrack(album.title?incomplete?.id??null:null,false);
      query('.music-upload').textContent=!album.title?'Renseigne le titre de la création.':incomplete?
        'Renseigne un nom et un MP3 pour cette chanson.':'Ajoute au moins une chanson.';
      query('[data-field=title]')?.focus();return;
    }
    try{
      await persist();
      const files=archive?[]:collectMedia(album).filter(path=>editor.files[path]&&!editor.files[path].sent);
      const failures=[];
      for(const [index,path] of files.entries()){
        const {file,name}=editor.files[path],label=(index+1)+'/'+files.length+' · '+name;
        upload.textContent=label;
        try{
          await service.upload(path,file,(done,total)=>upload.textContent=label+' · '+Math.floor(100*done/total)+' %',editor.files[path],persist);
          editor.files[path].sent=true;await persist();
        }catch(error){failures.push(name+' : '+error.message);}
      }
      if(failures.length){upload.textContent=failures.join(' · ')+' · Enregistre de nouveau pour reprendre.';return;}
      const saved=await service.save(album);
      const cover=editor?.files[album.cover]?.thumbnail;
      if(!archive&&cover)thumbnails.remember(album.cover,cover);
      await discard();
      if(!matchesArtist(album))selectedArtist='';
      activeId=saved.id;
      trackId=track()?.id||album.tracks[0]?.id;
      if(archive&&playback.state().album?.id===saved.id)playback.select(null,null);
      await load();
      // Keep playing the existing track unless a required media file was removed or replaced.
      const current=playback.state(),latest=library?.albums.find(entry=>entry.id===current.album?.id);
      if(current.track){
        const updated=latest?.tracks.find(entry=>entry.id===current.track.id);
        if(!updated||updated.audio!==current.track.audio||updated.video!==current.track.video||updated.youtubeId!==current.track.youtubeId)playback.select(latest,updated);
      }
      message(archive?'Création supprimée. Tu peux la restaurer depuis les paramètres.':'Album enregistré.');
    }catch(error){if(upload.isConnected)upload.textContent=error.message;else message(error.message);}
    finally{setEditorBusy(false);const form=query('.music-form');if(form)form.inert=false;}
  }
  element.addEventListener('input',event=>{
    const input=event.target;
    if(!editor)return;
    const row=editor.album.tracks.find(item=>item.id===input.closest('[data-track-edit]')?.dataset.trackEdit)||editor.album;
    const field=input.dataset.field,member=input.dataset.member;
    if(field)row[field]=field==='private'?input.value==='yes':input.value;
    if(row!==editor.album){
      const selected=query('[data-edit-select="'+CSS.escape(row.id)+'"]');
      if(selected&&field==='title')selected.querySelector('strong').textContent=row.title||'Titre sans nom';
      if(selected&&(field==='lyrics'||field==='youtubeUrl'))selected.querySelector('.music-track-indicators').innerHTML=trackStatus(row);
    }
    if(member)editor.album.access=input.checked?[...new Set([...editor.album.access,member])]:editor.album.access.filter(id=>id!==member);
    if(field||member)later();
    if(field==='private')drawEditor();
  });
  element.addEventListener('change',async event=>{
    const input=event.target,kind=input.dataset.file;
    if(editor&&input.hasAttribute('data-artist-choice')){
      const choice=input.selectedOptions[0];
      editor.newArtist=!choice.value;
      editor.album.artist=choice.value?choice.textContent:'';
      drawEditor();
      query(editor.newArtist?'[data-field=artist]':'[data-artist-choice]')?.focus({preventScroll:true});
      later();return;
    }
    if(!editor||!kind||!input.files.length||busy)return;
    const draft=editor;
    const files=[...input.files],item=editor.album.tracks.find(row=>row.id===input.closest('[data-track-edit]')?.dataset.trackEdit);
    setEditorBusy(true);query('.music-form').inert=true;
    try{
      if(kind==='tracks')await addTracks(files,draft);
      else if(kind==='lyrics'){
        if(files[0].size>256*1024)throw new Error('Le fichier de paroles dépasse 256 ko.');
        item.lyrics=new TextDecoder('utf-8',{fatal:true}).decode(await files[0].arrayBuffer());
      }else{
        const owner=kind==='cover'?editor.album:item;
        const old=owner[kind];
        if(kind==='audio'){
          const duration=await durationOf(files[0]);
          if(!duration)throw new Error('MP3 illisible.');
          owner[kind]=stage(files[0],kind,draft);owner.duration=duration;
        }else {
          mimeFor(files[0],kind);
          if(kind==='video'&&!await durationOf(files[0],'video'))throw new Error('Clip MP4 illisible.');
          if(kind==='cover'){
            const bitmap=await createImageBitmap(files[0]).catch(()=>null);
            if(!bitmap)throw new Error('Pochette illisible.');
            bitmap.close();
          }
          owner[kind]=stage(files[0],kind,draft);
          if(kind==='cover')draft.files[owner[kind]].thumbnail=await makeCoverThumbnail(files[0]).catch(()=>null);
        }
        dropPreview(old);
      }
      if(editor===draft){draftRevision++;await persist();}
    }catch(error){const status=query('.music-upload');if(status)status.textContent=error.message;}
    finally{setEditorBusy(false);if(editor===draft){drawEditor({resetBody:kind==='tracks'});if(kind==='tracks')query('[data-edit-select][aria-pressed=true]')?.scrollIntoView({block:'nearest'});}}

  });
  element.addEventListener('dragstart',event=>{
    const row=event.target.closest('.music-track-grip')?.closest('[data-edit-row]');
    if(!row||!editor||busy)return;
    draggedTrack=row.dataset.editRow;
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',draggedTrack);
  });
  element.addEventListener('dragover',event=>{
    const list=event.target.closest('.music-editor-index');
    if(!list||!draggedTrack||busy)return;
    const row=event.target.closest('[data-edit-row]')||list.lastElementChild;
    if(!row)return;
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
    const previous=list.querySelector('[data-drop-side]');
    if(previous&&previous!==row)previous.removeAttribute('data-drop-side');
    const rect=row.getBoundingClientRect();
    row.dataset.dropSide=event.clientY<rect.top+rect.height/2?'before':'after';
  });
  element.addEventListener('drop',event=>{
    const list=event.target.closest('.music-editor-index'),row=list?.querySelector('[data-drop-side]');
    if(!row||!draggedTrack||!editor||busy)return;
    event.preventDefault();
    const tracks=editor.album.tracks,id=draggedTrack;
    const from=tracks.findIndex(track=>track.id===id);
    const target=tracks.findIndex(track=>track.id===row.dataset.editRow)+(row.dataset.dropSide==='after'?1:0);
    clearTrackDrag();
    moveEditorTrack(id,target-(from<target?1:0));
  });
  element.addEventListener('dragend',clearTrackDrag);
  element.addEventListener('submit',event=>{
    if(event.target.matches('.music-form')){event.preventDefault();void save();}
  });
  element.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if(!button)return;
    const {album,track:song,m:action,download:media,artistFilter,actionAlbum,editSelect}=button.dataset;
    if(editSelect&&editor&&!busy){
      chooseTrack(editSelect,event.detail!==0);
      if(event.detail===0)query('[data-track-edit] [data-field=title]')?.focus();
      return;
    }
    if(artistFilter!==undefined){
      selectedArtist=artistFilter;
      if(!active()||!matchesArtist(active())){
        const next=filteredAlbums()[0];
        activeId=next?.id;trackId=next?.tracks[0]?.id;cinema=false;
      }
      draw();
      query('.music-artists [aria-pressed=true]')?.focus({preventScroll:true});
      return;
    }
    if(action==='library'){
      listening=false;cinema=false;playback.setPageVisible(false);
      draw();
      query('.music-album[aria-pressed=true]')?.focus({preventScroll:true});
      return;
    }
    if(album){
      if(busy||editor&&!editor.paused)return;
      const playing=playback.state();
      activeId=album;trackId=active().tracks[0]?.id;cinema=false;listening=true;
      playback.setPageVisible(true);
      if(!playerClosed&&track()&&playing.paused&&playing.album?.id!==album)playback.select(active(),track());
      draw();
      query('.music-back')?.focus({preventScroll:true});
      return;
    }
    if(song){playerClosed=false;trackId=song;cinema=false;playError('');playback.select(active(),track(),true);return;}
    if(media){
      try{const a=document.createElement('a');a.href=await service.url(media,true);a.rel='noreferrer';a.click();}
      catch(error){message(error.message);}return;
    }
    const rowId=button.closest('[data-track-edit]')?.dataset.trackEdit,index=editor?.album.tracks.findIndex(row=>row.id===rowId),row=index>=0?editor.album.tracks[index]:null;
    if(action==='audio'||action==='clip'){
      if(playback.state().track?.id!==trackId)playback.select(active(),track());
      if(action==='audio')cinema=false;
      if(action==='clip'){playerClosed=false;playError('');}
      playback.changeMode(action);refreshPlayer();
    }else if(action==='stage-play'){
      playerClosed=false;playError('');
      if(playback.state().track?.id!==trackId)playback.select(active(),track(),true);
      else void playback.toggle();
    }
    else if(action==='cinema'){cinema=!cinema;button.textContent=cinema?'Mode normal':'Mode cinéma';updateStage();}
    else if(action==='fullscreen'){try{if(!await playback.fullscreen())throw new Error();}catch{cinema=true;updateStage();}}
    else if(action==='add'||action==='edit'){
      const picked=library?.albums.find(entry=>entry.id===actionAlbum&&entry.editable);
      if(action==='add'||picked)void startEditor(picked);
    }
    else if(action==='pause-draft')void pauseDraft();
    else if(action==='resume-draft')resumeDraft();
    else if(action==='reload')void load();
    else if(action==='export'){
      const picked=library?.albums.find(entry=>entry.id===actionAlbum);
      if(picked)exportAlbum(picked);
    }
    else if(action==='close-export')query('.music-export').hidden=true;
    else if(action==='manifest'){
      const picked=library?.albums.find(entry=>entry.id===actionAlbum);
      if(picked)download(service.export(picked),'album-phild.json');
    }
    else if(action==='edit-album'&&editor)chooseTrack(null);
    else if(action==='toggle-insert'&&editor){
      editor.insertionOpen=!editor.insertionOpen;
      drawEditor();query(editor.insertionOpen?'[data-insert-position]':'[data-m=toggle-insert]')?.focus({preventScroll:true});
    }else if(action==='insert-track'&&editor){
      const track={id:crypto.randomUUID(),title:'',duration:null,audio:null,lyrics:'',video:null};
      editor.album.tracks.splice(Number(query('[data-insert-position]').value),0,track);
      chooseTrack(track.id,false);
      query('[data-edit-select][aria-pressed=true]')?.scrollIntoView({block:'nearest'});
      query('[data-track-edit] [data-field=title]')?.focus();
    }else if((action==='up'||action==='down')&&row)moveEditorTrack(row.id,index+(action==='up'?-1:1),action);
    else if(action==='remove-track'&&row){
      const tracks=editor.album.tracks;
      tracks.splice(index,1);dropPreview(row.audio);dropPreview(row.video);
      chooseTrack((tracks[index]||tracks[index-1])?.id??null);
    }
    else if(action==='remove-video'&&row){const old=row.video;row.video=null;dropPreview(old);drawEditor();later();}
    else if(action==='archive'||action==='discard'){
      const confirmation=document.createElement('button');confirmation.type='button';confirmation.textContent=action==='archive'?'Confirmer la suppression':'Confirmer l’abandon';
      confirmation.onclick=()=>action==='archive'?void save(true):void discard();button.replaceWith(confirmation);confirmation.focus();
    }
  });
  function closePlayer(){
    playerClosed=true;draggingProgress=false;cinema=false;
    playError('');playback.select(null,null);
    if(visible)query('.music-tracks [aria-pressed=true]')?.focus({preventScroll:true});
  }
  const commands={close:closePlayer,shuffle:playback.setShuffle,repeat:playback.setRepeat,previous:()=>playback.go(-1),next:()=>playback.go(1),play:()=>{playError('');void playback.toggle();}};
  bar.addEventListener('click',event=>commands[event.target.closest('[data-m]')?.dataset.m]?.());
  bar.addEventListener('input',event=>{
    const input=event.target;
    if(input.dataset.control==='volume')playback.setVolume(Number(input.value));
    if(input.dataset.control==='seek'){draggingProgress=true;bar.querySelector('output').textContent=time(Number(input.value));}
  });
  bar.addEventListener('change',event=>{
    if(event.target.dataset.control==='seek'){draggingProgress=false;playback.seek(Number(event.target.value));}
  });
  async function mountRemoved(panel,statusText=''){
    const result=await service.list();
    if(!panel.isConnected||panel.hidden)return;
    const archived=(result.archived||[]).filter(entry=>entry.editable);
    panel.replaceChildren();
    const status=document.createElement('p');
    status.setAttribute('role','status');
    status.textContent=statusText||(!archived.length?'Aucune création supprimée.':'');
    if(status.textContent)panel.append(status);
    for(const entry of archived){
      const restore=document.createElement('button');
      restore.type='button';restore.textContent='Restaurer '+entry.title;
      restore.onclick=async()=>{
        for(const button of panel.querySelectorAll('button'))button.disabled=true;
        try{
          await service.save({...entry,archived:false,mutation:crypto.randomUUID()});
          await load({silent:true});
          await mountRemoved(panel,'Création restaurée.');
        }catch(error){
          status.textContent=error.message;
          if(!status.isConnected)panel.prepend(status);
          for(const button of panel.querySelectorAll('button'))button.disabled=false;
        }
      };
      panel.append(restore);
    }
  }
  window.addEventListener('pagehide',()=>{if(editor&&draftRevision!==savedDraftRevision)void persist();});
  for(const name of ['focus','online'])window.addEventListener(name,()=>void monitor?.check());
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void monitor?.check();});
  return {
    mountRemoved,
    beforeRender(){if(element.isConnected){playback.suspendYouTube();moveVideo();element.remove();}},
    mount(main){
      const returning=!visible;
      visible=true;
      playback.setPageVisible(listening);
      main.replaceChildren(element);
      if(!connected){element.textContent='Reconnecte-toi au Bazar pour ouvrir Musique.';return;}
      if(!element.hasChildNodes()||listening&&viewedSong!==track()?.id||editor?.paused&&!listening&&!query('[data-m=resume-draft]'))draw();else {renderedTrack=null;updateStage();}
      monitor?.start();
      if(!library)void load();
      else if(returning)void monitor?.check();
    },
    leave(){visible=false;cinema=false;playback.setPageVisible(false);moveVideo();},
    signIn(){if(!connected){connected=true;if(visible){draw();monitor?.start();void load();}}},
    signOut(){if(!connected)return;sessionVersion++;connected=false;listening=false;monitor?.stop();if(editor&&draftRevision!==savedDraftRevision)void persist();clearTimeout(saveTimer);library=null;editor=null;editorKey=null;updateDraftGuard();thumbnails.configure(null);knownCovers.clear();for(const url of previews.values())URL.revokeObjectURL(url);previews.clear();playback.select(null,null);element.textContent=visible?'Reconnecte-toi au Bazar pour ouvrir Musique.':'';}
  };
}
