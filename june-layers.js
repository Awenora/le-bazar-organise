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
   if(seasonalIllustrationObject(month.getMonth()+1)===path)applyJuneDecoration();
   return url;
  })
   .catch(()=>{setTimeout(()=>seasonalIllustrationLoads.delete(path),15000);return '';});
  seasonalIllustrationLoads.set(path,request);
 }
 return seasonalIllustrationLoads.get(path);
}
const seasonalDecorationRatios={1:1024/1536,2:1024/1536,3:1024/1536,4:1145/1374,5:1024/1536,6:1199/1312,7:1024/1536,8:1310/1200,9:1024/1536,10:1024/1536,11:1024/1536,12:1024/1536};
function juneDecorationMode(){return innerWidth<=700?'mobile':'desktop';}
function seasonalDecorationKey(){return month.getMonth()===5?'june-decoration':'seasonal-decoration';}
function seasonalDecorationSelected(){return ['june-decoration','seasonal-decoration'].includes(visualEditSession?.key);}
function juneDecorationSettings(){const prefs=visualEditSession?.draft||data.visualPreferences,n=month.getMonth()+1,mode=juneDecorationMode(),p=prefs?.seasonalDecorations?.[n]?.[mode]||(n===6?prefs?.juneDecoration?.[mode]:null)||{};return {x:-89,y:0,hidden:false,locked:false,...p,width:p.width??p.scale??80,height:p.height??p.scale??87};}
function cleanSeasonalDecorationModes(raw){const out={};for(const mode of ['desktop','mobile']){const p=raw?.[mode];if(!p)continue;const q={};for(const [k,min,max]of [['scale',20,150],['width',20,200],['height',20,200],['x',-3000,3000],['y',-3000,3000]])if(Number.isFinite(p[k]))q[k]=Math.max(min,Math.min(max,p[k]));for(const k of ['hidden','locked'])if(typeof p[k]==='boolean')q[k]=p[k];out[mode]=q;}return out;}
const juneCleanBefore=cleanVisualPreferences;
cleanVisualPreferences=function(raw){const out=juneCleanBefore(raw);if(raw?.juneDecoration)out.juneDecoration=cleanSeasonalDecorationModes(raw.juneDecoration);if(raw?.seasonalDecorations){out.seasonalDecorations={};for(let n=1;n<=12;n++)if(raw.seasonalDecorations[n])out.seasonalDecorations[n]=cleanSeasonalDecorationModes(raw.seasonalDecorations[n]);}return out;};
function applyJuneDecoration(){
 const n=month.getMonth()+1,originalUrl=originalSeasonalIllustration(n);if(!originalUrl)return;
 const p=juneDecorationSettings(),object=seasonalIllustrationObject(n);
 const custom=seasonalIllustrationUrls.get(object),url=custom||originalUrl;
 if(object&&!custom&&!p.hidden&&!seasonalIllustrationLoads.has(object))
  void loadSeasonalIllustration(object);
 const size=window.BAZAR_SEASONAL_MOBILE?.[url],image=seasonalDecorationImages.get(url);
 const ratio=custom&&image?.naturalHeight?image.naturalWidth/image.naturalHeight:size?size[0]/size[1]:seasonalDecorationRatios[n];
 const width=innerHeight*ratio*p.width/100;
 const variant=seasonalAsset(url,width,innerHeight*p.height/100);
 if(!p.hidden&&!seasonalDecorationImages.has(variant)){
  const image=new Image();seasonalDecorationImages.set(variant,image);
  image.onload=()=>{
   if(!size&&!custom)seasonalDecorationRatios[n]=image.naturalWidth/image.naturalHeight;
   if(!size&&month.getMonth()+1===n)applyJuneDecoration();
  };
  if(variant!==url)image.onerror=()=>{image.onerror=null;image.src=url;if(month.getMonth()+1===n)applyJuneDecoration();};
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
allVisualCandidates=function(){const list=juneCandidatesBefore();list.push({key:seasonalDecorationKey(),el:document.body,label:'Fond de '+month.toLocaleDateString('fr-FR',{month:'long'})+' · illustration indépendante',min:20,max:200});return list;};
const juneSelectorBefore=visualSelector;
visualSelector=function(key){return ['june-decoration','seasonal-decoration'].includes(key)?'body':juneSelectorBefore(key);};
const juneValuesBefore=visualValues;
visualValues=function(key){return ['june-decoration','seasonal-decoration'].includes(key)?{}:juneValuesBefore(key);};
const juneResetBefore=resetVisualElement;
resetVisualElement=function(){if(!seasonalDecorationSelected())return juneResetBefore();const n=month.getMonth()+1;if(visualEditSession.draft.seasonalDecorations)delete visualEditSession.draft.seasonalDecorations[n];if(n===6)delete visualEditSession.draft.juneDecoration;applyJuneDecoration();renderVisualEditor();};
const juneEditorBefore=renderVisualEditor;
renderVisualEditor=function(){
 juneEditorBefore();if(!seasonalDecorationSelected())return;
 const panel=$('#visualEditorPanel'),p=juneDecorationSettings(),box=document.createElement('fieldset');box.id='juneDecorationSettings';
 box.innerHTML='<legend>Illustration de '+month.toLocaleDateString('fr-FR',{month:'long'})+' — '+(juneDecorationMode()==='mobile'?'Téléphone':'PC')+'</legend><p>Le fond beige reste à 100 %. Réglages indépendants pour ce mois, conservés les années suivantes.</p><label><input type="checkbox" data-june-property="locked" '+(p.locked?'checked':'')+'> Conserver les proportions</label>'+[['width','Largeur (%)',20,200],['height','Hauteur (%)',20,200],['x','Décalage horizontal (px)',-3000,3000],['y','Décalage vertical (px)',-3000,3000]].map(([key,label,min,max])=>'<label class="visual-field">'+label+'<input type="number" data-june-property="'+key+'" min="'+min+'" max="'+max+'" step="1" value="'+p[key]+'"></label>').join('')+'<label><input type="checkbox" data-june-property="hidden" '+(p.hidden?'checked':'')+'> Masquer l’illustration (récupérable ici)</label>';
 panel.querySelector('#visualReset').before(box);
 box.querySelectorAll('[data-june-property]').forEach(input=>input.oninput=()=>{const key=input.dataset.juneProperty,flag=['hidden','locked'].includes(key),value=flag?input.checked:input.valueAsNumber;if(!flag&&!Number.isFinite(value))return;const current=juneDecorationSettings(),n=month.getMonth()+1,root=visualEditSession.draft.seasonalDecorations??={};root[n]??={};const mode=juneDecorationMode();root[n][mode]??={...current};const target=root[n][mode];target[key]=value;if((current.locked&&['width','height'].includes(key))||(key==='locked'&&value)){const size=key==='locked'?current.width:Math.max(20,Math.min(200,value));target.width=target.height=size;for(const name of ['width','height'])box.querySelector('[data-june-property='+name+']').value=size;}visualEditSession.draft=cleanVisualPreferences(visualEditSession.draft);applyJuneDecoration();});
};
function openSeasonalIllustrations(){
 const months=new Intl.DateTimeFormat('fr',{month:'long',timeZone:'UTC'});
 const choices=Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'">'+months.format(new Date(Date.UTC(2026,i,1)))+'</option>').join('');
 modal('<h2>Fonds saisonniers</h2><form id="seasonalIllustrationForm">'+
  '<label class="field">Mois<select name="month">'+choices+'</select></label>'+
  '<label class="field">Importer une illustration<input type="file" name="illustration" accept="image/png,image/jpeg,image/webp"></label>'+
  '<img class="seasonal-illustration-preview" alt="Aperçu de l’illustration" hidden>'+
  '<p role="status" data-illustration-status></p>'+
  '<div class="actions"><button type="button" data-illustration-reset>Rétablir l’illustration d’origine</button>'+
  '<button class="primary" type="submit" disabled>Enregistrer</button></div></form>');
 const form=$('#seasonalIllustrationForm'),dialog=form.closest('dialog'),picker=form.elements.illustration,monthChoice=form.elements.month;
 const preview=form.querySelector('img'),status=form.querySelector('[data-illustration-status]');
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
