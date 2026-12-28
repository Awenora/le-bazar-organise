(() => {
  const id=new URLSearchParams(location.search).get('v');
  if(!/^[A-Za-z0-9_-]{11}$/.test(id||'')||!document.referrer)return;
  const parentOrigin=new URL(document.referrer).origin;
  const report=(action,value)=>parent.postMessage({channel:'bazar-youtube',action,value},parentOrigin);
  let player,timer;
  function sendState(){
    report('state',{state:player.getPlayerState(),position:player.getCurrentTime(),duration:player.getDuration()});
  }
  window.onYouTubeIframeAPIReady=()=>{
    const frame=document.createElement('iframe');
    frame.id='video';
    frame.title='Clip YouTube';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
    frame.allowFullscreen=true;
    const url=new URL('https://www.youtube-nocookie.com/embed/'+id);
    url.search=new URLSearchParams({enablejsapi:'1',playsinline:'1',rel:'0',
      origin:parentOrigin,widget_referrer:parentOrigin});
    frame.src=url.href;
    document.getElementById('video').replaceWith(frame);
    player=new YT.Player(frame,{
      events:{
        onReady(){report('ready');sendState();},
        onStateChange(){
          sendState();clearInterval(timer);
          if(player.getPlayerState()===1)timer=setInterval(sendState,500);
        },
        onError(event){clearInterval(timer);report('error',event.data);},
        onAutoplayBlocked(){report('blocked');}
      }
    });
  };
  window.addEventListener('message',event=>{
    if(event.source!==parent||event.origin!==parentOrigin||event.data?.channel!=='bazar-youtube'||!player)return;
    const {action,value}=event.data;
    if(action==='play')player.playVideo();
    if(action==='pause')player.pauseVideo();
    if(action==='seek'&&Number.isFinite(value))player.seekTo(Math.max(0,value),true);
    if(action==='volume'&&Number.isFinite(value))player.setVolume(Math.max(0,Math.min(1,value))*100);
  });
  const api=document.createElement('script');
  api.src='https://www.youtube.com/iframe_api';
  api.onerror=()=>report('error');
  document.head.append(api);
})();
