/* One independent illustration per month, shared across years; original assets unchanged. */
const seasonalDecorationImages=new Map();
const seasonalIllustrationLoads=new Map(),seasonalIllustrationUrls=new Map();
function originalSeasonalIllustration(n){return window.BAZAR_THEME?.months?.[n]||'';}
function seasonalIllustrationObject(n){return data.seasonalIllustrations?.[n]||'';}
function loadSeasonalIllustration(path){
 const cloud=window.BazarCloud,hash=typeof path==='string'&&path.match(/\/([0-9a-f]{64})\.(?:png|webp|jpg)$/)?.[1];
 if(!hash||path.split('/').length!==2||!path.startsWith(cloud?.household+'/')||!cloud?.media)return Promise.resolve('');
 if(seasonalIllustrationUrls.has(path))return Promise.resolve(seasonalIllustrationUrls.get(path));
 if(!seasonalIllustrationLoads.has(path)){
  const request=cloud.media.objectUrl(path,hash).then(url=>{
   seasonalIllustrationUrls.set(path,url);
   if(seasonalIllustrationObject(seasonalDisplayMonth())===path)applyJuneDecoration();
   return url;
  })
   .catch(()=>{setTimeout(()=>seasonalIllustrationLoads.delete(path),15000);return '';});
  seasonalIllustrationLoads.set(path,request);
 }
 return seasonalIllustrationLoads.get(path);
}
const seasonalDecorationRatios={1:1024/1536,2:1024/1536,3:1024/1536,4:1145/1374,5:1024/1536,6:1199/1312,7:1024/1536,8:1310/1200,9:1024/1536,10:1024/1536,11:1024/1536,12:1024/1536};
function juneDecorationMode(){return visualEditSession?.seasonalMode??(innerWidth<=700?'mobile':'desktop');}
function seasonalDisplayMonth(){return visualEditSession?.seasonalMonth??month.getMonth()+1;}
function seasonalDecorationKey(){return seasonalDisplayMonth()===6?'june-decoration':'seasonal-decoration';}
function seasonalDecorationSelected(){return ['june-decoration','seasonal-decoration'].includes(visualEditSession?.key);}
function juneDecorationSettings(){const prefs=visualEditSession?.draft||data.visualPreferences,n=seasonalDisplayMonth(),mode=juneDecorationMode(),p=prefs?.seasonalDecorations?.[n]?.[mode]||(n===6?prefs?.juneDecoration?.[mode]:null)||{};return {x:-89,y:0,hidden:false,locked:false,...p,width:p.width??p.scale??80,height:p.height??p.scale??87};}
function cleanSeasonalDecorationModes(raw){const out={};for(const mode of ['desktop','mobile']){const p=raw?.[mode];if(!p)continue;const q={};for(const [k,min,max]of [['scale',20,150],['width',5,400],['height',5,400],['x',-3000,3000],['y',-3000,3000]])if(Number.isFinite(p[k]))q[k]=Math.max(min,Math.min(max,p[k]));for(const k of ['hidden','locked'])if(typeof p[k]==='boolean')q[k]=p[k];out[mode]=q;}return out;}
const juneCleanBefore=cleanVisualPreferences;
cleanVisualPreferences=function(raw){const out=juneCleanBefore(raw);if(raw?.juneDecoration)out.juneDecoration=cleanSeasonalDecorationModes(raw.juneDecoration);if(raw?.seasonalDecorations){out.seasonalDecorations={};for(let n=1;n<=12;n++)if(raw.seasonalDecorations[n])out.seasonalDecorations[n]=cleanSeasonalDecorationModes(raw.seasonalDecorations[n]);}return out;};
let seasonalDecorationBounds=null;
function applyJuneDecoration(){
 const n=seasonalDisplayMonth(),originalUrl=originalSeasonalIllustration(n);if(!originalUrl)return;
 const p=juneDecorationSettings(),object=seasonalIllustrationObject(n);
 const custom=seasonalIllustrationUrls.get(object),url=custom||originalUrl;
 if(object&&!custom&&!p.hidden&&!seasonalIllustrationLoads.has(object))
  void loadSeasonalIllustration(object);
 const size=window.BAZAR_SEASONAL_MOBILE?.[url],image=seasonalDecorationImages.get(url);
 const ratio=custom&&image?.naturalHeight?image.naturalWidth/image.naturalHeight:size?size[0]/size[1]:seasonalDecorationRatios[n];
 const width=innerHeight*ratio*p.width/100,height=innerHeight*p.height/100;
 seasonalDecorationBounds=p.hidden?null:{left:p.x,right:p.x+width,top:(innerHeight-height)/2+p.y,bottom:(innerHeight+height)/2+p.y};
 const variant=seasonalAsset(url,width,innerHeight*p.height/100);
 if(!p.hidden&&!seasonalDecorationImages.has(variant)){
  const image=new Image();seasonalDecorationImages.set(variant,image);
  image.onload=()=>{
   if(!size&&!custom)seasonalDecorationRatios[n]=image.naturalWidth/image.naturalHeight;
   if(!size&&seasonalDisplayMonth()===n)applyJuneDecoration();
  };
  if(variant!==url)image.onerror=()=>{image.onerror=null;image.src=url;if(seasonalDisplayMonth()===n)applyJuneDecoration();};
  image.src=variant;
 }
 const original='assets/Fond texturé Beige.png',optimized=seasonalAsset(original,innerWidth,innerHeight);
 const textureOptions='image-set(url('+JSON.stringify(optimized)+') type("image/webp"), url('+JSON.stringify(original)+') type("image/png"))';
 const texture=optimized!==original&&CSS.supports('background-image',textureOptions)?textureOptions:'url('+JSON.stringify(original)+')';
 const decor='url('+JSON.stringify(seasonalDecorationImages.get(variant)?.src||variant)+')';
 Object.assign(document.body.style,{backgroundImage:p.hidden?texture:decor+','+texture,backgroundSize:p.hidden?'100vw 100dvh':width+'px '+p.height+'dvh,100vw 100dvh',backgroundPosition:p.hidden?'center center':'calc(0% + '+p.x+'px) calc(50% + '+p.y+'px),center center',backgroundRepeat:'no-repeat',backgroundAttachment:'fixed'});
}
const juneSeasonBefore=applySeasonalBackground;
applySeasonalBackground=function(image,key){juneSeasonBefore(image,key);if(key===seasonalMonthKey(month))applyJuneDecoration();};
const juneApplyBefore=applyVisualPreferences;
applyVisualPreferences=function(){juneApplyBefore();applyJuneDecoration();};
addEventListener('resize',applyJuneDecoration);
const juneCandidatesBefore=allVisualCandidates;
allVisualCandidates=function(){const list=juneCandidatesBefore();list.push({key:seasonalDecorationKey(),el:document.body,label:'Fond de '+seasonalMonthName(seasonalDisplayMonth())+' · illustration indépendante',min:20,max:200});return list;};
const juneSelectorBefore=visualSelector;
visualSelector=function(key){return ['june-decoration','seasonal-decoration'].includes(key)?'body':juneSelectorBefore(key);};
const juneValuesBefore=visualValues;
visualValues=function(key){return ['june-decoration','seasonal-decoration'].includes(key)?{}:juneValuesBefore(key);};
function seasonalMonthName(n){return new Date(2026,n-1,15).toLocaleDateString('fr-FR',{month:'long'});}
function startSeasonalDecorationEditor(n=month.getMonth()+1){
 if(visualEditSession||!originalSeasonalIllustration(n))return;
 startVisualEditor(n);
}
document.addEventListener('click',event=>{
 if(visualEditSession?.seasonalMonth||document.querySelector('dialog[open]')||event.detail===0||!seasonalDecorationBounds||
    !event.target.matches('body,#main,.layout,.calendar,.day.blank'))return;
 const {left,right,top,bottom}=seasonalDecorationBounds;
 if(event.clientX<left||event.clientX>=right||event.clientY<top||event.clientY>=bottom)return;
 if(visualEditSession)selectVisualTarget(seasonalDecorationKey());else startSeasonalDecorationEditor();
});
function writeSeasonalDecoration(settings){
 const root=visualEditSession.draft.seasonalDecorations??={};
 (root[seasonalDisplayMonth()]??={})[juneDecorationMode()]=settings;
}
const juneResetBefore=resetVisualElement;
resetVisualElement=function(){
 if(!seasonalDecorationSelected())return juneResetBefore();
 const n=seasonalDisplayMonth();
 if(visualEditSession.seasonalMonth){
  const desktop=juneDecorationMode()==='desktop';
  writeSeasonalDecoration({width:desktop?90:80,height:desktop?102:87,x:desktop?-58:-89,y:0,hidden:false,locked:false});
 }
 else{
  if(visualEditSession.draft.seasonalDecorations)delete visualEditSession.draft.seasonalDecorations[n];
  if(n===6)delete visualEditSession.draft.juneDecoration;
 }
 applyJuneDecoration();renderVisualEditor();
};
const juneEditorBefore=renderVisualEditor;
renderVisualEditor=function(){
 juneEditorBefore();if(!seasonalDecorationSelected())return;
 const panel=$('#visualEditorPanel'),p=juneDecorationSettings(),focused=!!visualEditSession.seasonalMonth;
 const box=document.createElement('fieldset');box.id='juneDecorationSettings';
 if(focused)panel.querySelector('h2').textContent='Illustration de '+seasonalMonthName(seasonalDisplayMonth());
 box.innerHTML='<legend>'+ (focused?'Dimensions · ':'Illustration de '+seasonalMonthName(seasonalDisplayMonth())+' · ')+(juneDecorationMode()==='mobile'?'Téléphone':'Ordinateur')+'</legend>'+
  '<label><input type="checkbox" data-june-property="locked" '+(p.locked?'checked':'')+'> Conserver les proportions</label>'+
  [['width','Largeur',5,400],['height','Hauteur',5,400],['x','Décalage horizontal',-3000,3000],['y','Décalage vertical',-3000,3000]].map(([key,label,min,max])=>{
   const dimension=key==='width'||key==='height',unit=dimension?'%':'px';
   return '<div class="seasonal-size-field"><label class="visual-field">'+label+' ('+unit+')<input type="number" data-june-property="'+key+'" min="'+min+'" max="'+max+'" step="1" value="'+p[key]+'"></label>'+
    (dimension?'<input type="range" aria-label="'+label+' ('+unit+'), curseur" data-june-property="'+key+'" min="'+min+'" max="'+max+'" value="'+p[key]+'">':'')+'</div>';
  }).join('')+'<label><input type="checkbox" data-june-property="hidden" '+(p.hidden?'checked':'')+'> Masquer l’illustration</label>';
 const reset=panel.querySelector('#visualReset');
 if(focused)reset.textContent='Rétablir la taille et la position d’origine';
 reset.before(box);
 const fields=[...box.querySelectorAll('[data-june-property]')];
 for(const input of fields){
  const key=input.dataset.juneProperty,flag=input.type==='checkbox';
  input.oninput=()=>{
   if(!flag&&!Number.isFinite(input.valueAsNumber))return;
   const current=juneDecorationSettings();
   current[key]=flag?input.checked:Math.max(Number(input.min),Math.min(Number(input.max),input.valueAsNumber));
   if((current.locked&&(key==='width'||key==='height'))||(key==='locked'&&input.checked)){
    const size=current[key==='height'?'height':'width'];
    current.width=current.height=size;
   }
   writeSeasonalDecoration(current);
   for(const other of fields)if(other!==input&&other.type!=='checkbox')other.value=current[other.dataset.juneProperty];
   applyJuneDecoration();
  };
  if(input.type==='number')input.onchange=()=>{input.value=juneDecorationSettings()[key];};
 }
};
function openSeasonalIllustrations(){
 const months=new Intl.DateTimeFormat('fr',{month:'long',timeZone:'UTC'});
 const choices=Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'">'+months.format(new Date(Date.UTC(2026,i,1)))+'</option>').join('');
 modal('<h2>Fonds saisonniers</h2><form id="seasonalIllustrationForm">'+
  '<label class="field">Mois<select name="month">'+choices+'</select></label>'+
  '<label class="field">Importer une illustration<input type="file" name="illustration" accept="image/png,image/jpeg,image/webp"></label>'+
  '<button type="button" data-illustration-size>Ajuster la taille et la position</button>'+
  '<img class="seasonal-illustration-preview" alt="Aperçu de l’illustration" hidden>'+
  '<p role="status" data-illustration-status></p>'+
  '<div class="actions"><button type="button" data-illustration-reset>Rétablir l’illustration d’origine</button>'+
  '<button class="primary" type="submit" disabled>Enregistrer</button></div></form>');
 const form=$('#seasonalIllustrationForm'),dialog=form.closest('dialog'),picker=form.elements.illustration,monthChoice=form.elements.month;
 const preview=form.querySelector('img'),status=form.querySelector('[data-illustration-status]');
 const sizeButton=form.querySelector('[data-illustration-size]');
 const reset=form.querySelector('[data-illustration-reset]'),submit=form.querySelector('button[type=submit]');
 let pending,previewUrl,revision=0;
 const active=()=>form.isConnected&&dialog.open;
 monthChoice.value=String(month.getMonth()+1);
 function clearPreview(){
  if(previewUrl)URL.revokeObjectURL(previewUrl);
  previewUrl=null;
 }
 dialog.addEventListener('close',clearPreview,{once:true});
 function show(url){preview.hidden=!url;if(url)preview.src=url;else preview.removeAttribute('src');}
 function buttons(busy){
  monthChoice.disabled=picker.disabled=busy;
  sizeButton.disabled=busy||pending!==undefined;
  reset.disabled=busy||!seasonalIllustrationObject(monthChoice.value)&&!pending||pending===null;
  submit.disabled=busy||pending===undefined;
 }
 async function refresh(){
  const stamp=++revision,n=Number(monthChoice.value);
  pending=undefined;picker.value='';status.textContent='';clearPreview();buttons(false);
  const path=seasonalIllustrationObject(n);
  show(seasonalAsset(originalSeasonalIllustration(n)));
  const url=path&&await loadSeasonalIllustration(path);
  if(url&&active()&&stamp===revision)show(url);
 }
 monthChoice.onchange=refresh;
 sizeButton.onclick=()=>startSeasonalDecorationEditor(Number(monthChoice.value));
 picker.onchange=async()=>{
  const file=picker.files[0];picker.value='';if(!file)return;
  const stamp=++revision;
  buttons(true);status.textContent='Préparation de l’aperçu…';
  try{
   const blob=await readFamilyPhoto(file,{maxSide:2200,square:false,asBlob:true,preserveAlpha:true});
   if(!active()||stamp!==revision)return;
   if(blob.size>3*1024*1024)throw Error('L’illustration optimisée dépasse 3 Mo.');
   clearPreview();previewUrl=URL.createObjectURL(blob);pending=blob;show(previewUrl);
   status.textContent='';
  }catch(error){if(active()&&stamp===revision)status.textContent=error.message;}
  finally{if(active()&&stamp===revision)buttons(false);}
 };
 reset.onclick=()=>{
  revision++;pending=null;clearPreview();status.textContent='';
  show(seasonalAsset(originalSeasonalIllustration(Number(monthChoice.value))));buttons(false);
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  if(pending===undefined||submit.disabled)return;
  const n=monthChoice.value,cloud=window.BazarCloud;
  buttons(true);status.textContent='Enregistrement de l’illustration…';
  try{
   let path='';
   if(pending){
    if(!cloud?.backend?.newImage)throw Error('Connecte-toi au Bazar familial pour enregistrer cette illustration.');
    path=await cloud.backend.newImage(pending,[{path:['seasonalIllustrations',n],originalReference:'illustration:'+crypto.randomUUID()}]);
   }
   if(!active())return;
   const previous=data.seasonalIllustrations,next={...previous};
   if(path)next[n]=path;else delete next[n];
   data.seasonalIllustrations=next;
   if(!save()){
    if(previous===undefined)delete data.seasonalIllustrations;else data.seasonalIllustrations=previous;
    throw Error('L’illustration n’a pas pu être enregistrée. Réessaie.');
   }
   dialog.close();applyJuneDecoration();toast('Illustration enregistrée.');
  }catch(error){if(active())status.textContent=error.message;}
  finally{if(active())buttons(false);}
 };
 void refresh();
}
applyJuneDecoration();
