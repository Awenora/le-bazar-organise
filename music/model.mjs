export const mimeTypes={
  cover:{'image/jpeg':'jpg','image/png':'png','image/webp':'webp'},
  audio:{'audio/mpeg':'mp3'},
  video:{'video/mp4':'mp4'}
};
export const maximumBytes={cover:5*1024**2,audio:30*1024**2,video:50*1024**2};
export function albumOrder(albums=[]){
  return albums.filter(album=>!album.archived).sort((a,b)=>
    (b.release||'').localeCompare(a.release||'')||b.order-a.order);
}
export function artistName(album){return album?.artist?.trim()||'PhilD';}
export const artistKey=name=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
export function libraryArtists(albums=[]){
  const artists=new Map([['phild','PhilD'],['gg','GG']]);
  for(const album of albums){
    const name=artistName(album),key=artistKey(name);
    if(!artists.has(key))artists.set(key,name);
  }
  return artists;
}
export function releaseFormat(album){
  if(album.format==='album'||album.format==='single')return album.format;
  return album.tracks?.length===1?'single':'album';
}
export function collectMedia(album){
  return [album.cover,...album.tracks.flatMap(track=>[track.audio,track.video])].filter(Boolean);
}
export function audioTitle(fileName){
  const basename=fileName.replace(/\.mp3$/i,'');
  const number=basename.match(/^(\d+)[. _-]+/);
  return {suggestion:basename.slice(number?.[0].length||0).trim(),order:number?Number(number[1]):null};
}
export function mimeFor(file,kind){
  const supported=mimeTypes[kind],ext=file.name.split('.').at(-1).toLowerCase();
  const detected=Object.keys(supported).find(mime=>supported[mime]===ext||(ext==='jpeg'&&supported[mime]==='jpg'));
  if(!detected||(!file.size||file.size>maximumBytes[kind]))throw new Error('Format non accepté ou fichier trop volumineux (maximum '+maximumBytes[kind]/1024**2+' Mo).');
  return detected;
}
const decoder=new TextDecoder();
function synchsafe(view,start){return [0,1,2,3].reduce((n,i)=>n*128+(view.getUint8(start+i)&127),0);}
export function id3(buffer){
  const view=new DataView(buffer);
  if(view.byteLength<10||decoder.decode(buffer.slice(0,3))!=='ID3')return {};
  const version=view.getUint8(3),flags=view.getUint8(5);
  if(![3,4].includes(version)||flags&0xc0)return {};
  const end=Math.min(view.byteLength,10+synchsafe(view,6)),data={};
  for(let offset=10;offset+10<=end;){
    const tag=decoder.decode(buffer.slice(offset,offset+4));
    const size=version===4?synchsafe(view,offset+4):view.getUint32(offset+4);
    if(!size||offset+10+size>end)break;
    if(['TIT2','TRCK'].includes(tag)&&view.getUint16(offset+8)===0){
      const encoding=['iso-8859-1','utf-16','utf-16be','utf-8'][view.getUint8(offset+10)];
      const value=encoding&&new TextDecoder(encoding).decode(buffer.slice(offset+11,offset+10+size)).replace(/\0/g,'').trim();
      if(tag==='TIT2'&&value)data.title=value;
      if(tag==='TRCK'&&Number.parseInt(value,10)>0)data.order=Number.parseInt(value,10);
    }
    offset+=size+10;
  }
  return data;
}
export function nextTrack(tracks,current,step,shuffle,repeat,random=Math.random){
  if(!tracks.length)return null;
  if(shuffle&&tracks.length>1){
    const other=tracks.filter(track=>track.id!==current);
    return other[Math.floor(random()*other.length)];
  }
  const index=tracks.findIndex(t=>t.id===current)+step;
  return tracks[index]||(repeat?tracks[(index+tracks.length)%tracks.length]:null);
}
