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

const embedOrigin='https://www.youtube-nocookie.com';

export function youtubePlayer({onChange,onError,onEnded}){
  const element=document.createElement('div');
  element.className='music-youtube';
  const errorMessages={
    100:'YouTube indique que ce clip est privé ou introuvable.',
    101:'YouTube n’autorise pas la lecture intégrée de ce clip.',
    150:'YouTube n’autorise pas la lecture intégrée de ce clip.',
    153:'YouTube n’a pas pu identifier le Bazar pour lire ce clip.'
  };
  let frame,id,timeout,handshake,ready,paused=true,duration=0,position=0;
  let playRequested=false,volume=1,start=0,failure='';
  function send(event,detail={}){
    frame?.contentWindow?.postMessage(JSON.stringify({event,id,channel:'widget',...detail}),embedOrigin);
  }
  function command(func,...args){send('command',{func,args});}
  function stopHandshake(){
    clearTimeout(timeout);
    clearInterval(handshake);
  }
  function stop(){
    stopHandshake();
    frame?.remove();
    frame=null;ready=false;paused=true;duration=0;position=0;playRequested=false;failure='';
  }
  function fail(text){
    failure=text;paused=true;
    onError(text);onChange();
  }
  function listen(event){
    if(!frame||event.source!==frame.contentWindow||event.origin!==embedOrigin)return;
    let message;
    try{message=JSON.parse(event.data);}catch{return;}
    if(message?.id!==id||message.channel!=='widget')return;
    if(message.event==='onReady'){
      if(ready)return;
      stopHandshake();ready=true;
      for(const name of ['onError','onAutoplayBlocked','onStateChange'])command('addEventListener',name);
      command('setVolume',volume*100);
      if(start)command('seekTo',start,true);
      if(playRequested)command('playVideo');
    }else if(message.event==='onError'||message.event==='onAutoplayBlocked'){
      stopHandshake();playRequested=false;
      fail(message.event==='onAutoplayBlocked'?'Touche Lecture dans la vidéo ou passe en Audio.':
        (errorMessages[message.info]||'Clip YouTube indisponible.')+' Choisis Audio pour écouter la chanson.');
      return;
    }else if(['initialDelivery','infoDelivery','onStateChange'].includes(message.event)){
      const info=message.info;
      if(Number.isFinite(info?.currentTime))position=info.currentTime;
      if(Number.isFinite(info?.duration))duration=info.duration;
      const state=message.event==='onStateChange'?info:info?.playerState;
      if(Number.isFinite(state)){
        const wasPaused=paused;
        paused=state!==1&&state!==3;
        if(state===1&&failure){failure='';onError('');}
        if(state===0&&!wasPaused){onEnded();return;}
      }
    }else return;
    onChange();
  }
  window.addEventListener('message',listen);
  return {
    element,stop,
    get loaded(){return Boolean(frame);},get failure(){return failure;},
    get canRetry(){return Boolean(failure&&!ready);},
    get paused(){return paused;},get failed(){return Boolean(failure);},
    get duration(){return duration;},
    get currentTime(){return position;},
    set currentTime(value){if(Number.isFinite(value)){if(ready)command('seekTo',value,true);else start=value;}},
    set volume(value){volume=value;if(ready)command('setVolume',value*100);},
    open(videoId,{position=0,play=false}={}){
      stop();
      if(!idPattern.test(videoId||''))return;
      id=crypto.randomUUID();start=position;playRequested=play;
      frame=document.createElement('iframe');
      frame.title='Clip YouTube';
      frame.referrerPolicy='strict-origin-when-cross-origin';
      frame.setAttribute('allow','autoplay; encrypted-media; fullscreen; picture-in-picture');
      frame.allowFullscreen=true;
      const url=new URL('/embed/'+videoId,embedOrigin);
      url.search=new URLSearchParams({enablejsapi:'1',playsinline:'1',rel:'0',origin:location.origin});
      frame.src=url.href;
      frame.addEventListener('load',()=>send('listening'),{once:true});
      element.append(frame);
      handshake=setInterval(()=>send('listening'),300);
      timeout=setTimeout(()=>{
        stopHandshake();
        fail('Le clip ne se charge pas. Choisis Audio pour écouter la chanson.');
      },8000);
    },
    play(){playRequested=true;if(ready)command('playVideo');},
    pause(){playRequested=false;if(ready)command('pauseVideo');}
  };
}
