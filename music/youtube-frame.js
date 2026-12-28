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
    player=new YT.Player('video',{
      host:'https://www.youtube-nocookie.com',
      videoId:id,
      playerVars:{playsinline:1,rel:0,origin:location.origin},
      events:{
        onReady(){report('ready');sendState();},
        onStateChange(){
          sendState();clearInterval(timer);
          if(player.getPlayerState()===1)timer=setInterval(sendState,500);
        },
        onError(){clearInterval(timer);report('error');},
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
