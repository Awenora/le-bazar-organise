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
function isTabletSeasonalLayout(){return document.documentElement.classList.contains('tablet-layout');}
function juneDecorationMode(){return visualEditSession?.seasonalMode??(innerWidth<=700&&!isTabletSeasonalLayout()?'mobile':'desktop');}
function seasonalDisplayMonth(){return visualEditSession?.seasonalPreviewMonth??visualEditSession?.seasonalMonth??month.getMonth()+1;}
function seasonalDecorationKey(){return seasonalDisplayMonth()===6?'june-decoration':'seasonal-decoration';}
function seasonalDecorationSelected(){return ['june-decoration','seasonal-decoration'].includes(visualEditSession?.key);}
const seasonalProperties={
 illustration:{width:[5,400],height:[5,400],x:[-3000,3000],y:[-3000,3000],alpha:[0,100]},
 title:{x:[0,100],y:[0,100],fontSize:[8,200],weight:[0,900],spacing:[-5,30],angle:[-180,180]}
};
const monthTitleDirections={horizontal:'horizontal-tb',vertical:'vertical-rl',empile:'vertical-rl'};
const monthTitleKey='seasonal-month-title';
function seasonalDefaults(kind,mode){
 if(kind==='title'){
  const tablet=isTabletSeasonalLayout()&&mode==='desktop';
  return {x:tablet?6:4,y:50,font:'classique',fontSize:tablet?42:mode==='mobile'?34:72,weight:400,
   spacing:0,angle:0,orientation:'vertical',reverse:true,bold:false,italic:true,visible:tablet};
 }
 return {x:mode==='desktop'?-58:-89,y:0,width:mode==='desktop'?90:80,height:mode==='desktop'?102:87,
  hidden:false,locked:false,alpha:100};
}
function seasonalGroup(kind){return kind==='title'?'seasonalMonthTitles':'seasonalDecorations';}
function desktopMonthFonts(preferences){
 const fonts={};
 for(const [scope,modes] of Object.entries(preferences?.seasonalMonthTitles||{})){
  const font=modes.desktop?.font;
  if((scope==='all'||/^(?:[1-9]|1[0-2])$/.test(scope))&&isMonthTitleFont(font))fonts[scope]=font;
 }
 return fonts;
}
function includeSharedMonthFonts(preferences){
 const shared=data.seasonalMonthFonts;
 if(!shared)return;
 const titles=preferences.seasonalMonthTitles??={};
 for(const scope of ['all',...Array.from({length:12},(_,i)=>String(i+1))]){
  const local=titles[scope]?.desktop;
  const font=shared[scope];
  if(isMonthTitleFont(font))((titles[scope]??={}).desktop??={}).font=font;
  else if(local)delete local.font;
 }
}
function nextSharedMonthFonts(edit){
 const before=desktopMonthFonts(edit.baseline),after=desktopMonthFonts(edit.draft);
 const scopes=new Set([...Object.keys(before),...Object.keys(after)]);
 if([...scopes].every(scope=>before[scope]===after[scope]))return data.seasonalMonthFonts;
 const next={...(data.seasonalMonthFonts??before)};
 for(const scope of scopes){
  if(before[scope]===after[scope])continue;
  if(after[scope])next[scope]=after[scope];
  else delete next[scope];
 }
 return next;
}
function shareExistingMonthFonts(){
 if(window.BAZAR_PHONE||isTabletSeasonalLayout()||Object.hasOwn(data,'seasonalMonthFonts'))return;
 const fonts=desktopMonthFonts(data.visualPreferences);
 if(!Object.keys(fonts).length)return;
 data.seasonalMonthFonts=fonts;
 if(!save())delete data.seasonalMonthFonts;
}
function seasonalSettings(kind){
 const prefs=visualEditSession?.draft||data.visualPreferences,n=seasonalDisplayMonth(),mode=juneDecorationMode();
 const group=prefs?.[seasonalGroup(kind)];
 const legacy=kind==='illustration'&&n===6?prefs?.juneDecoration?.[mode]:null;
 const shared=group?.all?.[mode];
 const patch=group?.[n]?.[mode]||legacy;
 const inherited={...shared,...patch};
 if(kind==='title'&&mode==='desktop'&&!visualEditSession&&data.seasonalMonthFonts){
  const font=data.seasonalMonthFonts[n]??data.seasonalMonthFonts.all;
  inherited.font=isMonthTitleFont(font)?font:seasonalDefaults(kind,mode).font;
 }
 if(kind==='illustration'&&patch?.scale!==undefined){
  if(patch.width===undefined)inherited.width=patch.scale;
  if(patch.height===undefined)inherited.height=patch.scale;
 }
 return {...seasonalDefaults(kind,mode),...inherited};
}
function juneDecorationSettings(){return seasonalSettings('illustration');}
function cleanSeasonalModes(raw,kind){
 const out={};
 for(const mode of ['desktop','mobile']){
  const p=raw?.[mode];if(!p)continue;
  const normalized={};
  const ranges=kind==='illustration'?{...seasonalProperties.illustration,scale:[20,150]}:seasonalProperties.title;
  for(const [name,[min,max]] of Object.entries(ranges))
   if(Number.isFinite(p[name]))normalized[name]=Math.max(min,Math.min(max,p[name]));
  for(const name of kind==='illustration'?['hidden','locked']:['bold','italic','visible','reverse'])
   if(typeof p[name]==='boolean')normalized[name]=p[name];
  if(kind==='title'){
   if(isMonthTitleFont(p.font))normalized.font=p.font;
   if(isCustomMonthTitleFont(p.font)&&typeof p.fontName==='string')normalized.fontName=p.fontName.slice(0,100);
   if(Object.hasOwn(monthTitleDirections,p.orientation))normalized.orientation=p.orientation;
   if(p.color===null||/^#[0-9a-f]{6}$/i.test(p.color||''))normalized.color=p.color;
  }
  out[mode]=normalized;
 }
 return out;
}
const juneCleanBefore=cleanVisualPreferences;
cleanVisualPreferences=function(raw){
 const out=juneCleanBefore(raw);
 if(raw?.juneDecoration)out.juneDecoration=cleanSeasonalModes(raw.juneDecoration,'illustration');
 for(const kind of ['illustration','title']){
  const key=seasonalGroup(kind);
  if(!raw?.[key])continue;
  out[key]={};
  for(const n of ['all',...Array.from({length:12},(_,i)=>i+1)])
   if(raw[key][n])out[key][n]=cleanSeasonalModes(raw[key][n],kind);
 }
 return out;
};
const seasonalLayers=document.createElement('div');
seasonalLayers.id='seasonalDecorLayers';
seasonalLayers.innerHTML='<div id="seasonalArtwork" aria-hidden="true"></div><span id="seasonalMonthTitle" hidden></span>';
document.body.prepend(seasonalLayers);
const seasonalArtwork=$('#seasonalArtwork'),seasonalTitle=$('#seasonalMonthTitle');
let seasonalDecorationBounds=null,seasonalTextureSize='',seasonalArtworkPaint='';
function applySeasonalTexture(){
 const texture='assets/Fond texturé Beige.png',optimized=seasonalAsset(texture,innerWidth,innerHeight);
 if(seasonalTextureSize!==optimized||!document.body.style.backgroundImage){
  seasonalTextureSize=optimized;
  const options='image-set(url('+JSON.stringify(optimized)+') type("image/webp"), url('+JSON.stringify(texture)+') type("image/png"))';
  Object.assign(document.body.style,{backgroundImage:optimized!==texture&&CSS.supports('background-image',options)?options:'url('+JSON.stringify(texture)+')',
   backgroundSize:'100vw 100dvh',backgroundPosition:'center',backgroundRepeat:'no-repeat',backgroundAttachment:'fixed'});
 }
}
function applyJuneDecoration(){
 applySeasonalTexture();
 if(window.BAZAR_PHONE&&!visualEditSession?.seasonalMonth){
  seasonalArtwork.hidden=seasonalTitle.hidden=true;
  seasonalDecorationBounds=null;seasonalArtworkPaint='';
  return;
 }
 const n=seasonalDisplayMonth(),originalUrl=originalSeasonalIllustration(n);if(!originalUrl)return;
 const p=juneDecorationSettings(),staged=visualEditSession?.seasonalImages?.get(n);
 const object=staged?'':seasonalIllustrationObject(n);
 const custom=staged?.url||seasonalIllustrationUrls.get(object),url=custom||originalUrl;
 if(object&&!custom&&!p.hidden&&!seasonalIllustrationLoads.has(object))void loadSeasonalIllustration(object);
 const spec=window.BAZAR_SEASONAL_MOBILE?.[url],image=seasonalDecorationImages.get(url);
 const ratio=custom&&image?.naturalHeight?image.naturalWidth/image.naturalHeight:spec?spec[0]/spec[1]:seasonalDecorationRatios[n];
 const width=innerHeight*ratio*p.width/100,height=innerHeight*p.height/100;
 const top=(innerHeight-height)/2+p.y;
 seasonalDecorationBounds=p.hidden?null:{left:p.x,right:p.x+width,top,bottom:top+height};
 const variant=seasonalAsset(url,width,height);
 if(!p.hidden&&!seasonalDecorationImages.has(variant)){
  const image=new Image();seasonalDecorationImages.set(variant,image);
  image.onload=()=>{
   if(!spec&&!custom)seasonalDecorationRatios[n]=image.naturalWidth/image.naturalHeight;
   if(!spec&&seasonalDisplayMonth()===n)applyJuneDecoration();
  };
  if(variant!==url)image.onerror=()=>{image.onerror=null;image.src=url;if(seasonalDisplayMonth()===n)applyJuneDecoration();};
  image.src=variant;
 }
 const source=seasonalDecorationImages.get(variant)?.src||variant;
 const paint=[source,width,height,p.x,top,p.alpha,p.hidden].join('|');
 if(seasonalArtworkPaint!==paint){
  seasonalArtworkPaint=paint;
  seasonalArtwork.hidden=p.hidden;
  Object.assign(seasonalArtwork.style,{backgroundImage:p.hidden?'none':'url('+JSON.stringify(source)+')',
   width:width+'px',height:height+'px',left:p.x+'px',top:top+'px',opacity:p.alpha/100});
 }
 const text=seasonalSettings('title');
 const name=seasonalMonthName(n);
 if(seasonalTitle.textContent!==name)seasonalTitle.textContent=name;
 seasonalTitle.hidden=!text.visible;
 if(!text.visible)return;
 Object.assign(seasonalTitle.style,{left:text.x+'%',top:text.y+'%',fontFamily:monthTitleFontFamily(text.font),fontSize:text.fontSize+'px',
  fontStyle:text.italic?'italic':'normal',color:text.color||'',
  letterSpacing:text.spacing+'px',writingMode:monthTitleDirections[text.orientation],textOrientation:text.orientation==='empile'?'upright':'mixed',
  transform:'translate(-50%,-50%) rotate('+text.angle+'deg)'+(text.reverse?' rotate(180deg)':'')});
 applyMonthTitleWeight(seasonalTitle,text);
}
const juneSeasonBefore=applySeasonalBackground;
applySeasonalBackground=function(image,key){
 juneSeasonBefore(image,key);
 if(key===seasonalMonthKey(month)){seasonalTextureSize='';applyJuneDecoration();}
};
const juneApplyBefore=applyVisualPreferences;
applyVisualPreferences=function(){juneApplyBefore();applyJuneDecoration();};
addEventListener('resize',applyJuneDecoration);
const juneCandidatesBefore=allVisualCandidates;
allVisualCandidates=function(){
 const list=juneCandidatesBefore();
 list.push({key:seasonalDecorationKey(),el:seasonalArtwork,label:'Illustration saisonnière'},
  {key:monthTitleKey,el:seasonalTitle,label:'Nom du mois'});
 return list;
};
const juneSelectorBefore=visualSelector;
visualSelector=function(key){
 if(['june-decoration','seasonal-decoration'].includes(key))return '#seasonalArtwork';
 if(key===monthTitleKey)return '#seasonalMonthTitle';
 return juneSelectorBefore(key);
};
const juneValuesBefore=visualValues;
visualValues=function(key){
 return ['june-decoration','seasonal-decoration',monthTitleKey].includes(key)?{}:juneValuesBefore(key);
};
function seasonalMonthName(n){return new Date(2026,n-1,15).toLocaleDateString('fr-FR',{month:'long'});}
function startSeasonalDecorationEditor(n=month.getMonth()+1){
 if(visualEditSession||!originalSeasonalIllustration(n))return;
 startVisualEditor(n);
}
function seasonalHit(event){
 if(!(event.target instanceof Element)||!event.target.matches('body,#main,.layout,.calendar,.day.blank'))return '';
 const {clientX:x,clientY:y}=event;
 const inside=b=>b&&x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom;
 if(!seasonalTitle.hidden&&inside(seasonalTitle.getBoundingClientRect()))return monthTitleKey;
 return inside(seasonalDecorationBounds)?seasonalDecorationKey():'';
}
document.addEventListener('click',event=>{
 if(document.querySelector('dialog[open]')||event.detail===0)return;
 if(performance.now()-lastSeasonalDrag<350)return;
 const key=seasonalHit(event);if(!key)return;
 if(!visualEditSession)startSeasonalDecorationEditor();
 if(visualEditSession?.key!==key)selectVisualTarget(key);
});
let seasonalDrag=null,lastSeasonalDrag=-Infinity;
document.addEventListener('pointerdown',event=>{
 if(!visualEditSession||event.button!==0||visualEditSession.seasonalSaving)return;
 const key=seasonalHit(event);if(!key||key!==visualEditSession.key)return;
 const kind=key===monthTitleKey?'title':'illustration',p=seasonalSettings(kind);
 seasonalDrag={id:event.pointerId,edit:visualEditSession,kind,startX:event.clientX,startY:event.clientY,x:p.x,y:p.y};
});
document.addEventListener('pointermove',event=>{
 const drag=seasonalDrag;
 if(!drag||drag.id!==event.pointerId||drag.edit!==visualEditSession)return;
 const dx=event.clientX-drag.startX,dy=event.clientY-drag.startY;
 if(!drag.moved&&Math.hypot(dx,dy)<5)return;
 if(!drag.moved){drag.moved=true;document.body.setPointerCapture(event.pointerId);}
 const positions={};
 for(const [key,delta,extent] of [['x',dx,innerWidth],['y',dy,innerHeight]]){
  const [min,max]=seasonalProperties[drag.kind][key];
  positions[key]=Math.max(min,Math.min(max,Math.round(drag[key]+(drag.kind==='title'?100*delta/extent:delta))));
 }
 writeSeasonalSettings(drag.kind,positions);
 for(const input of document.querySelectorAll('#juneDecorationSettings input[data-seasonal-setting=x],#juneDecorationSettings input[data-seasonal-setting=y]'))
  input.value=positions[input.dataset.seasonalSetting];
 applyJuneDecoration();
});
function endSeasonalDrag(event){
 if(seasonalDrag?.id!==event.pointerId)return;
 if(seasonalDrag.moved)lastSeasonalDrag=performance.now();
 seasonalDrag=null;
}
document.addEventListener('pointerup',endSeasonalDrag);
document.addEventListener('pointercancel',endSeasonalDrag);

function writeSeasonalSettings(kind,patch,all=visualEditSession.seasonalScope==='all'){
 const {draft}=visualEditSession,n=seasonalDisplayMonth(),mode=juneDecorationMode();
 const group=draft[seasonalGroup(kind)]??={};
 Object.assign((group[all?'all':n]??={})[mode]??={...(!all&&kind==='illustration'&&n===6?draft.juneDecoration?.[mode]:undefined)},patch);
 if(!all)return;
 for(const num of Object.keys(group)){
  if(num==='all')continue;
  for(const prop of Object.keys(patch))delete group[num]?.[mode]?.[prop];
  if(kind==='illustration'&&('width' in patch||'height' in patch))delete group[num]?.[mode]?.scale;
 }
 if(kind==='illustration'){
  const legacy=draft.juneDecoration?.[mode];
  for(const prop of Object.keys(patch))delete legacy?.[prop];
  if('width' in patch||'height' in patch)delete legacy?.scale;
 }
}
const juneResetBefore=resetVisualElement;
resetVisualElement=function(){
 if(!seasonalDecorationSelected()&&visualEditSession?.key!==monthTitleKey)return juneResetBefore();
 const kind=visualEditSession.key===monthTitleKey?'title':'illustration',mode=juneDecorationMode();
 const reset=seasonalDefaults(kind,mode);
 if(kind==='title')reset.color=null;
 writeSeasonalSettings(kind,reset);
 applyJuneDecoration();renderVisualEditor();
};
function seasonalNumber(key,label,value,[min,max],slider=false){
 const step=key==='weight'?10:1;
 return '<div class="seasonal-size-field"><label class="visual-field">'+label+
  '<input type="number" data-seasonal-setting="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>'+
  (slider?'<input type="range" aria-label="'+label+', curseur" data-seasonal-setting="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">':'')+'</div>';
}
function seasonalCheck(key,label,checked){
 return '<label class="seasonal-check"><input type="checkbox" data-seasonal-setting="'+key+'" '+(checked?'checked':'')+'> '+label+'</label>';
}
function seasonalSelect(key,label,value,choices){
 return '<label class="visual-field">'+label+'<select data-seasonal-setting="'+key+'">'+
  Object.entries(choices).map(([v,text])=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
}
const juneEditorBefore=renderVisualEditor;
renderVisualEditor=function(){
 juneEditorBefore();
 const edit=visualEditSession;
 if(!edit||(!seasonalDecorationSelected()&&edit.key!==monthTitleKey))return;
 const panel=$('#visualEditorPanel'),kind=edit.key===monthTitleKey?'title':'illustration';
 const p=seasonalSettings(kind),n=seasonalDisplayMonth();
 const box=document.createElement('fieldset');
 box.id='juneDecorationSettings';
 if(edit.seasonalMonth)panel.querySelector('h2').textContent='Décor de '+seasonalMonthName(n);
 box.innerHTML='<legend>'+seasonalMonthName(n)+' · '+(juneDecorationMode()==='mobile'?'Téléphone':'Ordinateur')+'</legend>'+
  '<div class="seasonal-switch"><button type="button" data-seasonal-element="illustration" aria-pressed="'+(kind==='illustration')+'">Illustration</button>'+
  '<button type="button" data-seasonal-element="title" aria-pressed="'+(kind==='title')+'">Nom du mois</button></div>'+
  '<div class="seasonal-editor-scope"><label>Prévisualiser<select data-seasonal-month>'+Array.from({length:12},(_,i)=>
   '<option value="'+(i+1)+'" '+(n===i+1?'selected':'')+'>'+seasonalMonthName(i+1)+'</option>').join('')+'</select></label>'+
  '<label>Modifier<select data-seasonal-scope><option value="month">Ce mois</option><option value="all" '+(edit.seasonalScope==='all'?'selected':'')+'>Tous les mois</option></select></label></div>';
 box.innerHTML+='<button type="button" data-seasonal-copy '+(edit.seasonalScope==='all'?'':'hidden')+'>Copier ces réglages à tous les mois</button>';
 const ranges=seasonalProperties[kind];
 const properties=kind==='illustration'?
  {width:'Largeur (%)',height:'Hauteur (%)',alpha:'Opacité (%)',x:'Position horizontale (px)',y:'Position verticale (px)'}:
  {x:'Position horizontale (%)',y:'Position verticale (%)',fontSize:'Taille (px)',weight:'Épaisseur du trait',spacing:'Espacement des lettres (px)',angle:'Rotation (°)'};
 if(kind==='illustration'){
  box.innerHTML+=seasonalCheck('locked','Conserver les proportions',p.locked)+
   seasonalCheck('hidden','Masquer l’illustration',p.hidden)+
   '<details><summary>Remplacer l’illustration</summary><label class="visual-field">Choisir une image sans texte<input type="file" data-seasonal-image accept="image/png,image/jpeg,image/webp"></label>'+
   '<button type="button" data-seasonal-original>Rétablir l’illustration d’origine</button></details>';
 }else{
  box.innerHTML+=seasonalCheck('visible','Afficher le nom du mois',p.visible)+
   '<p>Si le nom figure déjà dans l’image, utilise une illustration sans texte.</p>'+
   '<div class="seasonal-switch">'+seasonalCheck('bold','Gras',p.bold)+seasonalCheck('italic','Italique',p.italic)+'</div>'+
   seasonalSelect('font','Police',p.font,monthTitleFontChoices(edit))+
   '<label class="visual-field">Importer une police (TTF, OTF ou WOFF2)<input type="file" data-seasonal-font accept=".ttf,.otf,.woff2"></label>'+
   '<label class="visual-field">Couleur<input type="color" data-seasonal-setting="color" value="'+(p.color||(document.documentElement.classList.contains('bazar-dark')?'#f0e9dd':'#382719'))+'"></label>'+
   seasonalSelect('orientation','Orientation',p.orientation,{horizontal:'Horizontale',vertical:'Verticale',empile:'Lettres empilées'})+
   seasonalSelect('reverse','Sens de lecture',String(p.reverse),{false:'Normal',true:'Inversé'});
 }
 box.innerHTML+=Object.entries(properties).map(([key,label])=>seasonalNumber(key,label,p[key],ranges[key],['width','height','alpha','weight'].includes(key))).join('')+
  '<p role="status" data-seasonal-status></p>';
 const reset=panel.querySelector('#visualReset');
 reset.textContent=kind==='title'?'Réinitialiser le nom du mois':'Réinitialiser l’illustration';
 reset.before(box);
 box.querySelectorAll('[data-seasonal-element]').forEach(button=>button.onclick=()=>{
  selectVisualTarget(button.dataset.seasonalElement==='title'?monthTitleKey:seasonalDecorationKey());
 });
 const copy=box.querySelector('[data-seasonal-copy]');
 box.querySelector('[data-seasonal-scope]').onchange=event=>{edit.seasonalScope=event.target.value;copy.hidden=edit.seasonalScope!=='all';};
 copy.onclick=()=>{
  const settings=seasonalSettings(kind);
  if(kind==='title'&&!settings.color)settings.color=null;
  writeSeasonalSettings(kind,settings,true);
  applyJuneDecoration();seasonalEditorStatus(edit,'Réglages copiés dans le brouillon pour tous les mois.');
 };
 box.querySelector('[data-seasonal-month]').onchange=event=>{
  const labelSelected=edit.key===monthTitleKey;edit.seasonalPreviewMonth=Number(event.target.value);
  selectVisualTarget(labelSelected?monthTitleKey:seasonalDecorationKey());
 };
 const fields=[...box.querySelectorAll('[data-seasonal-setting]')];
 for(const input of fields){
  const key=input.dataset.seasonalSetting;
  input.oninput=()=>{
   const range=ranges[key];if(range&&!Number.isFinite(input.valueAsNumber))return;
   const current=seasonalSettings(kind);
   const value=range?Math.max(range[0],Math.min(range[1],input.valueAsNumber)):
    input.type==='checkbox'?input.checked:key==='reverse'?input.value==='true':input.value;
   const patch={[key]:value};
   if(kind==='title'&&key!=='visible'&&!current.visible){patch.visible=true;box.querySelector('[data-seasonal-setting=visible]').checked=true;}
   if(kind==='illustration'&&((current.locked&&['width','height'].includes(key))||(key==='locked'&&value))){
    const size=key==='locked'?current.width:value;patch.width=patch.height=size;
   }
   if(key==='font')patch.fontName=monthTitleFontChoices(edit)[value];
   writeSeasonalSettings(kind,patch);
   for(const other of fields)if(other!==input&&other.type!=='checkbox'&&Object.hasOwn(patch,other.dataset.seasonalSetting))
    other.value=patch[other.dataset.seasonalSetting];
   applyJuneDecoration();
  };
  if(input.type==='number')input.onchange=()=>{input.value=seasonalSettings(kind)[key];};
 }
 seasonalEditorStatus(edit,edit.seasonalStatus||'');
 if(edit.seasonalPreparing||edit.seasonalFontPreparing||edit.seasonalSaving)panel.querySelector('#visualSave').disabled=true;
 if(kind==='illustration')bindSeasonalImageControls(box,edit,n);
 else bindMonthTitleFontControl(box,edit,p.font);
};

function bindMonthTitleFontControl(box,edit,currentFont){
 const picker=box.querySelector('[data-seasonal-font]');
 if(isCustomMonthTitleFont(currentFont)&&!edit.seasonalStatus)
  void loadMonthTitleFont(currentFont).then(ok=>{
   if(!ok&&box.isConnected&&!edit.seasonalStatus&&seasonalSettings('title').font===currentFont)
    seasonalEditorStatus(edit,'Police personnalisée introuvable sur cet appareil. Tu peux réimporter son fichier.');
  });
 picker.onchange=async()=>{
  const file=picker.files[0];picker.value='';if(!file)return;
  const sequence=edit.seasonalFontSequence=(edit.seasonalFontSequence||0)+1;
  const month=seasonalDisplayMonth(),mode=juneDecorationMode(),all=edit.seasonalScope==='all';
  edit.seasonalFontPreparing=true;
  const button=$('#visualSave');if(button)button.disabled=true;
  seasonalEditorStatus(edit,'Préparation de la police…');
  try{
   const entry=await prepareMonthTitleFont(file);
   if(visualEditSession!==edit||edit.seasonalFontSequence!==sequence)return;
   previewMonthTitleFont(edit,entry);
   if(seasonalDisplayMonth()!==month||juneDecorationMode()!==mode){
    seasonalEditorStatus(edit,'Police importée dans le brouillon. Choisis-la dans la liste des polices.');
   }else{
    writeSeasonalSettings('title',{font:entry.id,fontName:entry.name,visible:true},all);
    seasonalEditorStatus(edit,'Police prête. Enregistre pour la conserver sur cet appareil.');
   }
   applyJuneDecoration();renderVisualEditor();
  }catch(error){
   if(visualEditSession===edit&&edit.seasonalFontSequence===sequence)seasonalEditorStatus(edit,error.message);
  }finally{
   if(visualEditSession===edit&&edit.seasonalFontSequence===sequence){
    edit.seasonalFontPreparing=false;
    const button=$('#visualSave');if(button)button.disabled=!!edit.seasonalPreparing;
   }
  }
 };
}

async function prepareSeasonalImage(file){
 const blob=await readFamilyPhoto(file,{maxSide:2200,square:false,asBlob:true,preserveAlpha:true});
 if(blob.size>3*1024*1024)throw Error('L’illustration optimisée dépasse 3 Mo.');
 return blob;
}
function uploadSeasonalImage(blob,months){
 const cloud=window.BazarCloud;
 if(!cloud?.backend?.newImage)throw Error('Connecte-toi au Bazar familial pour enregistrer cette illustration.');
 return cloud.backend.newImage(blob,months.map(n=>({path:['seasonalIllustrations',String(n)],originalReference:'illustration:'+crypto.randomUUID()})));
}
function seasonalReleaseImage(image){
 if(!image?.url)return;
 seasonalDecorationImages.delete(image.url);
 URL.revokeObjectURL(image.url);
}
function clearSeasonalImages(edit){
 for(const image of new Set(edit?.seasonalImages?.values()))seasonalReleaseImage(image);
 edit?.seasonalImages?.clear();
}
function seasonalEditorStatus(edit,message){
 edit.seasonalStatus=message;
 const status=$('#visualEditorPanel [data-seasonal-status]');
 if(status)status.textContent=message;
}
function stageSeasonalImage(edit,months,image){
 const images=edit.seasonalImages??=new Map(),previous=new Set(images.values());
 for(const n of months)images.set(n,image);
 const active=new Set(images.values());
 for(const old of previous)if(!active.has(old))seasonalReleaseImage(old);
 applyJuneDecoration();
}
function bindSeasonalImageControls(box,edit,n){
 const picker=box.querySelector('[data-seasonal-image]'),original=box.querySelector('[data-seasonal-original]');
 const selectedMonths=()=>edit.seasonalScope==='all'?Array.from({length:12},(_,i)=>i+1):[n];
 picker.onchange=async()=>{
  const file=picker.files[0];picker.value='';if(!file)return;
  const months=selectedMonths(),sequence=edit.seasonalImageSequence=(edit.seasonalImageSequence||0)+1;
  edit.seasonalPreparing=true;
  const saveButton=$('#visualSave');if(saveButton)saveButton.disabled=true;
  seasonalEditorStatus(edit,'Préparation de l’aperçu…');
  try{
   const blob=await prepareSeasonalImage(file);
   if(visualEditSession!==edit||edit.seasonalImageSequence!==sequence)return;
   stageSeasonalImage(edit,months,{blob,url:URL.createObjectURL(blob)});
   seasonalEditorStatus(edit,'Aperçu prêt. Clique sur Enregistrer pour appliquer l’image.');
  }catch(error){
   if(visualEditSession===edit&&edit.seasonalImageSequence===sequence)seasonalEditorStatus(edit,error.message);
  }finally{
   if(visualEditSession===edit&&edit.seasonalImageSequence===sequence){
    edit.seasonalPreparing=false;
    const saveButton=$('#visualSave');if(saveButton)saveButton.disabled=!!edit.seasonalFontPreparing;
   }
  }
 };
 original.onclick=()=>{
  edit.seasonalImageSequence=(edit.seasonalImageSequence||0)+1;
  edit.seasonalPreparing=false;
  stageSeasonalImage(edit,selectedMonths(),{});
  seasonalEditorStatus(edit,'Illustration d’origine dans l’aperçu. Enregistre pour la rétablir.');
  const saveButton=$('#visualSave');if(saveButton)saveButton.disabled=!!edit.seasonalFontPreparing;
 };
}
const closeBeforeSeasonal=closeVisualEditor;
closeVisualEditor=function(){
 if(visualEditSession?.seasonalSaving)return;
 clearSeasonalImages(visualEditSession);
 clearMonthTitleFonts(visualEditSession);
 return closeBeforeSeasonal();
};
const cancelBeforeSeasonal=cancelVisualChanges;
cancelVisualChanges=function(){
 const edit=visualEditSession;
 if(edit?.seasonalSaving)return;
 if(edit){
  edit.seasonalImageSequence=(edit.seasonalImageSequence||0)+1;
  edit.seasonalPreparing=false;edit.seasonalStatus='';
  edit.seasonalFontSequence=(edit.seasonalFontSequence||0)+1;edit.seasonalFontPreparing=false;
  clearMonthTitleFonts(edit);
  clearSeasonalImages(edit);
 }
 return cancelBeforeSeasonal();
};
const saveBeforeSeasonal=saveVisualEditor;
saveVisualEditor=function(){
 const edit=visualEditSession;
 if(edit?.seasonalPreparing||edit?.seasonalFontPreparing||edit?.seasonalSaving)return false;
 return edit?.seasonalImages?.size||edit?.seasonalFonts?.size?saveSeasonalAssets(edit):saveBeforeSeasonal();
};
async function saveSeasonalAssets(edit){
 const previous=data.seasonalIllustrations,next={...previous},groups=new Map();
 for(const [n,image] of edit.seasonalImages||[]){
  if(!image.blob){delete next[n];continue;}
  if(!groups.has(image))groups.set(image,[]);
  groups.get(image).push(n);
 }
 edit.seasonalSaving=true;
 const setDisabled=disabled=>$('#visualEditorPanel')?.querySelectorAll('button,input,select').forEach(el=>{el.disabled=disabled;});
 setDisabled(true);seasonalEditorStatus(edit,'Enregistrement du décor…');
 try{
  for(const [image,months] of groups){
   image.path??=await uploadSeasonalImage(image.blob,months);
   for(const n of months)next[n]=image.path;
  }
  await saveMonthTitleFonts(edit);
  if(edit.seasonalImages?.size)data.seasonalIllustrations=next;
  edit.seasonalSaving=false;
  if(saveBeforeSeasonal())return true;
  if(previous===undefined)delete data.seasonalIllustrations;
  else data.seasonalIllustrations=previous;
  seasonalEditorStatus(edit,'Enregistrement impossible. Le brouillon est conservé.');
 }catch(error){seasonalEditorStatus(edit,error.message);}
 edit.seasonalSaving=false;setDisabled(false);return false;
}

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
   const blob=await prepareSeasonalImage(file);
   if(!active()||stamp!==revision)return;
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
    path=await uploadSeasonalImage(pending,[n]);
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
