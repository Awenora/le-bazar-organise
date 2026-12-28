const idPattern=/^[A-Za-z0-9_-]{11}$/;
const hosts=new Set(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com']);

export function youtubeId(input){
  if(typeof input!=='string')return null;
  let url;
  try{url=new URL(input.trim());}catch{return null;}
  if(!['https:','http:'].includes(url.protocol)||url.port||url.username||url.password)return null;
  const [kind,value,...rest]=url.pathname.split('/').filter(Boolean);
  if(rest.length)return null;
  const id=url.hostname==='youtu.be'&&!value?kind:hosts.has(url.hostname)?
    kind==='watch'&&!value?url.searchParams.get('v'):['shorts','live','embed','v'].includes(kind)?value:null:null;
  return idPattern.test(id||'')?id:null;
}

export const youtubeLink=id=>idPattern.test(id||'')?'https://www.youtube.com/watch?v='+id:'';

export function youtubePlayer({onChange,onError,onEnded}){
  const errorMessages={
    100:'YouTube indique que ce clip est privé ou introuvable.',
    101:'YouTube n’autorise pas la lecture intégrée de ce clip.',
    150:'YouTube n’autorise pas la lecture intégrée de ce clip.',
    153:'YouTube n’a pas pu identifier le Bazar pour lire ce clip.'
  };
  const element=document.createElement('div');
  element.className='music-youtube';
  let frame,timer,ready=false,paused=true,failed=false,duration=0,position=0,playRequested=false,volume=1,start=0;
  let failure='';
  function fail(text){
    failure=text;failed=true;paused=true;
    onError(text);onChange();
  }
  function send(action,value){
    frame?.contentWindow?.postMessage({channel:'bazar-youtube',action,value},'*');
  }
  function stop(){
    clearTimeout(timer);
    frame?.remove();frame=null;ready=false;paused=true;failed=false;failure='';duration=0;position=0;playRequested=false;
  }
  function listen(event){
    if(!frame||event.source!==frame.contentWindow||event.origin!=='null'||event.data?.channel!=='bazar-youtube')return;
    const {action,value}=event.data;
    if(action==='ready'){
      clearTimeout(timer);ready=true;
      send('volume',volume);if(start)send('seek',start);
      if(playRequested)send('play');
    }else if(action==='state'){
      if(Number.isFinite(value?.position))position=value.position;
      if(Number.isFinite(value?.duration))duration=value.duration;
      paused=value?.state!==1&&value?.state!==3;
      if(value?.state===1){failed=false;failure='';onError('');}
      if(value?.state===0){onEnded();return;}
    }else if(action==='error'||action==='blocked'){
      clearTimeout(timer);playRequested=false;
      fail(action==='blocked'?'Touche Lecture dans la vidéo ou passe en Audio.':
        (errorMessages[value]||'Clip YouTube indisponible.')+' Choisis Audio pour écouter la chanson.');
      return;
    }else return;
    onChange();
  }
  window.addEventListener('message',listen);
  return {
    element,stop,
    get loaded(){return Boolean(frame);},get failure(){return failure;},
    get canRetry(){return failed&&!ready;},get paused(){return paused;},get failed(){return failed;},
    get duration(){return duration;},
    get currentTime(){return position;},
    set currentTime(value){if(Number.isFinite(value)){if(ready)send('seek',value);else start=value;}},
    set volume(value){volume=value;if(ready)send('volume',value);},
    open(id,{position=0,play=false}={}){
      stop();
      if(!idPattern.test(id||''))return;
      start=position;playRequested=play;
      frame=document.createElement('iframe');
      frame.title='Clip YouTube';
      frame.referrerPolicy='strict-origin-when-cross-origin';
      frame.setAttribute('sandbox','allow-scripts allow-presentation');
      frame.setAttribute('allow','autoplay; encrypted-media; fullscreen; picture-in-picture');
      frame.allowFullscreen=true;
      const url=new URL('./youtube-frame.html',import.meta.url);
      url.searchParams.set('v',id);
      url.searchParams.set('build','2');
      frame.src=url.href;
      element.append(frame);
      timer=setTimeout(()=>{if(!ready)fail('Le clip ne se charge pas. Choisis Audio pour écouter la chanson.');},8000);
    },
    play(){playRequested=true;if(ready)send('play');},
    pause(){playRequested=false;if(ready)send('pause');}
  };
}
