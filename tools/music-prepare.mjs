import {constants} from 'node:fs';
import {copyFile,mkdtemp,rmdir,stat,unlink} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';

const [kind,input,output]=process.argv.slice(2);
const types={audio:'.mp3',video:'.mp4',cover:'.jpg'};
if(!Object.hasOwn(types,kind)||!input||!output||path.extname(output).toLowerCase()!==types[kind]){
  console.error('Utilisation : node tools/music-prepare.mjs audio|video|cover fichier-source fichier-de-sortie');
  process.exitCode=2;
}else{
  const args={
    audio:['-map','0:a:0','-map_metadata','0','-c:a','libmp3lame','-b:a','192k'],
    video:['-map','0:v:0','-map','0:a:0?','-vf',"scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2",'-c:v','libx264','-preset','medium','-crf','24','-maxrate','1600k','-bufsize','3200k','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart'],
    cover:['-map','0:v:0','-frames:v','1','-vf',"scale='min(1200,iw)':'min(1200,ih)':force_original_aspect_ratio=decrease",'-q:v','3']
  };
  const maxBytes={audio:30*1024**2,video:47*1024**2,cover:5*1024**2};
  const temp=await mkdtemp(path.join(tmpdir(),'phild-media-'));
  const prepared=path.join(temp,'media'+types[kind]);
  try{
    await new Promise((resolve,reject)=>{
      const process=spawn(globalThis.process.env.PHILD_FFMPEG||'ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-i',input,...args[kind],prepared],{stdio:['ignore','ignore','pipe'],windowsHide:true});
      let errors='';
      process.stderr.on('data',chunk=>{if(errors.length<4000)errors+=chunk;});
      process.on('error',reject);
      process.on('close',code=>code===0?resolve():reject(new Error(errors.trim()||'FFmpeg s’est arrêté avec une erreur.')));
    });
    const [before,after]=await Promise.all([stat(input),stat(prepared)]);
    const keep=(kind==='audio'||kind==='cover')&&path.extname(input).toLowerCase()===types[kind]&&before.size<=after.size;
    const final=keep?before:after;
    if(!final.size||final.size>maxBytes[kind])throw new Error('Le fichier préparé dépasse la taille d’import. Pour un clip long, réduire sa résolution ou le découper.');
    await copyFile(keep?input:prepared,output,constants.COPYFILE_EXCL);
    console.log(JSON.stringify({kind,originalBytes:before.size,outputBytes:final.size,reencoded:!keep}));
  }finally{
    await unlink(prepared).catch(error=>{if(error.code!=='ENOENT')throw error;});
    await rmdir(temp);
  }
}
