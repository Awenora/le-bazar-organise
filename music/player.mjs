import {artistName,nextTrack} from './model.mjs?v=3';
import {youtubePlayer} from './youtube.mjs?v=3';

export const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export const time=value=>Number.isFinite(value)&&value>=0?Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0'):'—';

export function player(service,onChange,onError,beforePlay){
  const audio=document.createElement('audio'),video=document.createElement('video');
  for(const media of [audio,video])media.preload='none';
  video.playsInline=true;
  const dock=document.createElement('div');
  dock.hidden=true;
  dock.append(audio,video);
  document.body.append(dock);
  let album,track,mode='audio',sequence=0,shuffle=false,repeat=false,volume=1,pending=false,renewed=false,carry=0,wantsPlay=false,remoteVisible=false;
  const youtube=youtubePlayer({onChange:()=>{onChange();session();},onError,onEnded:()=>go(1,false)});
  const current=()=>mode==='clip'?(track?.youtubeId?youtube:video):audio;
  const loaded=media=>media===youtube?youtube.loaded:media.hasAttribute('src');
  function clear(media){media.pause();media.removeAttribute('src');media.load();}
  function state(){return {album,track,mode,shuffle,repeat,volume,pending,paused:current().paused,position:current().currentTime||carry,duration:current().duration||track?.duration};}
  function session(){
    if(!('mediaSession' in navigator))return;
    if(!track){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';return;}
    navigator.mediaSession.metadata=new MediaMetadata({title:track.title,album:album.title,artist:artistName(album)});
    navigator.mediaSession.playbackState=current().paused?'paused':'playing';
  }
  async function load(position=0,play=false){
    if(play)beforePlay();
    if(!remoteVisible)mode='audio';
    const token=++sequence,media=current(),path=track?.[mode==='clip'?'video':'audio'];
    wantsPlay=play;carry=position;pending=media!==youtube&&Boolean(path);
    for(const element of [audio,video])clear(element);
    youtube.stop();
    onChange();
    if(media===youtube){
      youtube.volume=volume;
      youtube.open(track.youtubeId,{position,play});
      onChange();session();return;
    }
    if(!path)return;
    try{
      const url=await service.url(path);
      if(token!==sequence)return;
      media.src=url;
      media.volume=volume;
      media.addEventListener('loadedmetadata',()=>{
        if(token!==sequence)return;
        if(position)media.currentTime=Math.max(0,Math.min(position,media.duration-.01));
        carry=0;onChange();
      },{once:true});
      pending=false;
      if(wantsPlay)await media.play();
      else if(position)media.load();
    }catch(error){if(token===sequence)onError(error.name==='NotAllowedError'?'Appuie sur Lecture pour reprendre.':'Le fichier est inaccessible.');}
    finally{if(token===sequence){pending=false;onChange();session();}}
  }
  function select(nextAlbum,nextTrack,play=false){
    if(album?.id===nextAlbum?.id&&track?.id===nextTrack?.id&&track?.audio===nextTrack?.audio&&track?.video===nextTrack?.video&&track?.youtubeId===nextTrack?.youtubeId){
      album=nextAlbum;track=nextTrack;
      if(play&&mode==='clip'){
        const position=current().currentTime||carry;
        mode='audio';renewed=false;void load(position,true);return;
      }
      onChange();if(play)toggle(false);return;
    }
    const position=track?.id===nextTrack?.id?current().currentTime:0;
    album=nextAlbum;track=nextTrack;mode='audio';renewed=false;
    // Selection only updates metadata. Request a playback URL on demand.
    if(!play){sequence++;pending=false;carry=0;wantsPlay=false;clear(audio);clear(video);youtube.stop();session();onChange();return;}
    void load(position,true);
  }
  function go(step,manual=true){
    if(!track)return;
    const next=nextTrack(album.tracks,track.id,step,shuffle,manual||repeat);
    if(next?.id===track.id){
      if(mode==='clip'){mode='audio';renewed=false;void load(0,true);}
      else{current().currentTime=0;void toggle(false);}
    }
    else if(next)select(album,next,true);
    else {wantsPlay=false;onChange();session();}
  }
  async function toggle(togglePause=true){
    const media=current();
    if(!track)return;
    if(pending&&togglePause){wantsPlay=!wantsPlay;return;}
    if(!media.paused&&togglePause){wantsPlay=false;media.pause();return;}
    if(!loaded(media)||(media===youtube&&youtube.canRetry)){renewed=false;await load(carry,true);return;}
    if(media.ended)media.currentTime=0;
    beforePlay();wantsPlay=true;
    try{await media.play();}catch{onError('Lecture inaccessible. Réessaie depuis le lecteur.');}
  }
  function changeMode(next){
    if(next==='clip'&&(!remoteVisible||!track?.video&&!track?.youtubeId))return;
    if(mode===next){
      if(next==='clip'&&current().paused)void toggle(false);
      return;
    }
    const previous=current(),position=previous.currentTime||carry;
    const playing=!previous.paused&&!previous.ended||previous===youtube&&youtube.failed&&wantsPlay;
    const hasSource=loaded(previous);
    mode=next;renewed=false;
    if(next==='clip'||hasSource||pending)void load(position,next==='clip'||playing||pending&&wantsPlay);
    else onChange();
  }
  function seek(position){if(Number.isFinite(current().duration))current().currentTime=position;}
  for(const media of [audio,video]){
    for(const event of ['timeupdate','durationchange','play','pause'])media.addEventListener(event,()=>{if(media===current()){onChange();if(['play','pause'].includes(event))session();}});
    media.addEventListener('playing',()=>{if(media===current())renewed=false;});
    media.addEventListener('ended',()=>{if(media===current())go(1,false);});
    media.addEventListener('error',()=>{
      if(media!==current()||!media.getAttribute('src'))return;
      if(renewed){onError('Le fichier est inaccessible.');return;}
      renewed=true;void load(media.currentTime||carry,wantsPlay);
    });
  }
  if('mediaSession' in navigator){
    const handlers={play:()=>toggle(false),pause:()=>{wantsPlay=false;current().pause();},previoustrack:()=>go(-1),nexttrack:()=>go(1),
      seekto:details=>seek(details.seekTime),seekbackward:details=>seek(current().currentTime-(details.seekOffset||10)),seekforward:details=>seek(current().currentTime+(details.seekOffset||10))};
    for(const [name,handler] of Object.entries(handlers))try{navigator.mediaSession.setActionHandler(name,handler);}catch{}
  }
  function suspendYouTube(){
    if(!youtube.loaded)return;
    youtube.stop();wantsPlay=false;carry=0;session();
  }
  return {state,select,toggle,go,changeMode,seek,video,dock,youtube,suspendYouTube,
    setPageVisible(visible){
      remoteVisible=visible;
      if(visible||mode!=='clip')return;
      carry=current().currentTime||carry;
      mode='audio';sequence++;pending=false;wantsPlay=false;renewed=false;
      clear(video);youtube.stop();session();onChange();
    },
    pauseForPreview(){wantsPlay=false;audio.pause();video.pause();suspendYouTube();onChange();},
    refresh(nextAlbum,nextTrack){
      const changed=track.video!==nextTrack.video||track.audio!==nextTrack.audio||track.youtubeId!==nextTrack.youtubeId;
      if(changed){select(nextAlbum,nextTrack);return;}
      album=nextAlbum;track=nextTrack;session();onChange();
    },
    setShuffle(){shuffle=!shuffle;onChange();},
    setRepeat(){repeat=!repeat;onChange();},
    setVolume(value){volume=value;audio.volume=value;video.volume=value;youtube.volume=value;onChange();},
    async fullscreen(){if(document.fullscreenElement){await document.exitFullscreen();return true;}if(video.webkitEnterFullscreen&&video.readyState){video.webkitEnterFullscreen();return true;}if(video.requestFullscreen){await video.requestFullscreen();return true;}return false;}
  };
}
