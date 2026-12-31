/* The calendar title is the only consumer of these faces. */
const monthTitleBaseFonts={
 classique:['Georgia','Georgia, serif'],
 interface:['Segoe UI','"Segoe UI", sans-serif'],
 livre:['Times New Roman','"Times New Roman", serif'],
 mono:['Espacement fixe','monospace']
};
const monthTitleCalligraphy={
 'great-vibes':'Great Vibes',allura:'Allura','alex-brush':'Alex Brush',
 'pinyon-script':'Pinyon Script',parisienne:'Parisienne','dancing-script':'Dancing Script',
 playball:'Playball','berkshire-swash':'Berkshire Swash',
 'mrs-saint-delafield':'Mrs Saint Delafield','mea-culpa':'Mea Culpa',tangerine:'Tangerine'
};
const monthTitleNaturalFineFonts=new Set(['mrs-saint-delafield','mea-culpa','tangerine']);
const monthTitleLoadedFonts=new Map();
const monthTitleFontJobs=new Map();
function isCustomMonthTitleFont(id){return typeof id==='string'&&/^custom-[a-f0-9]{64}$/.test(id);}
function isMonthTitleFont(id){return Object.hasOwn(monthTitleBaseFonts,id)||Object.hasOwn(monthTitleCalligraphy,id)||isCustomMonthTitleFont(id);}
function monthTitleFontFamily(id){
 if(Object.hasOwn(monthTitleBaseFonts,id))return monthTitleBaseFonts[id][1];
 if(!isMonthTitleFont(id))return monthTitleBaseFonts.classique[1];
 void loadMonthTitleFont(id);
 return '"month-title-'+id+'", Georgia, serif';
}
function monthTitleFontChoices(edit){
 const choices=Object.fromEntries(Object.entries(monthTitleBaseFonts).map(([id,[label]])=>[id,label]));
 Object.assign(choices,monthTitleCalligraphy);
 for(const modes of Object.values(edit.draft.seasonalMonthTitles||{}))
  for(const settings of Object.values(modes||{}))
   if(isCustomMonthTitleFont(settings?.font))choices[settings.font]=settings.fontName||'Police personnalisée';
 for(const [id,entry] of edit.seasonalFonts||[])choices[id]=entry.name;
 return choices;
}
function monthTitleFontTransaction(mode,action){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('bazar-polices-decors',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('polices');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,transaction=db.transaction('polices',mode);
   const result=action(transaction.objectStore('polices'));
   transaction.oncomplete=()=>{db.close();resolve(result?.result);};
   transaction.onabort=transaction.onerror=()=>{db.close();reject(transaction.error);};
  };
 });
}
function loadMonthTitleFont(id){
 if(monthTitleLoadedFonts.has(id))return Promise.resolve(true);
 if(monthTitleFontJobs.has(id))return monthTitleFontJobs.get(id);
 const job=(async()=>{
  let source,descriptors={display:'swap'};
  if(isCustomMonthTitleFont(id)){
   const font=await monthTitleFontTransaction('readonly',store=>store.get(id));
   if(!font)return false;
   source=font.bytes;
  }else if(Object.hasOwn(monthTitleCalligraphy,id)){
   source='url("'+new URL('assets/month-fonts/'+id+'.woff2',document.baseURI).href+'") format("woff2")';
   if(id==='dancing-script')descriptors.weight='400 700';
  }else return true;
  const face=await new FontFace('month-title-'+id,source,descriptors).load();
  if(!monthTitleLoadedFonts.has(id)){
   document.fonts.add(face);
   monthTitleLoadedFonts.set(id,face);
  }
  return true;
 })().catch(()=>false);
 monthTitleFontJobs.set(id,job);
 return job;
}
async function prepareMonthTitleFont(file){
 if(!/\.(ttf|otf|woff2)$/i.test(file.name))throw Error('Choisis un fichier TTF, OTF ou WOFF2.');
 const bytes=await file.arrayBuffer(),header=new DataView(bytes);
 if(bytes.byteLength<4||![0x00010000,0x4f54544f,0x774f4632,0x74727565].includes(header.getUint32(0)))
  throw Error('Ce fichier ne contient pas une police TTF, OTF ou WOFF2 valide.');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 const id='custom-'+Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
 let face=monthTitleLoadedFonts.get(id);
 if(!face)try{face=await new FontFace('month-title-'+id,bytes).load();}
 catch{throw Error('Le navigateur ne peut pas lire cette police. Essaie un autre fichier.');}
 const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,100)||'Police personnalisée';
 return {id,name,bytes,face};
}
function previewMonthTitleFont(edit,entry){
 const {id,face}=entry;
 document.fonts.add(face);
 monthTitleLoadedFonts.set(id,face);
 monthTitleFontJobs.delete(id);
 (edit.seasonalFonts??=new Map()).set(id,entry);
}
async function saveMonthTitleFonts(edit){
 const inUse=new Set(Object.values(edit.draft.seasonalMonthTitles||{}).flatMap(modes=>Object.values(modes).map(p=>p.font)));
 const entries=[...(edit.seasonalFonts?.values()||[])].filter(font=>inUse.has(font.id));
 if(!entries.length)return;
 try{
  await monthTitleFontTransaction('readwrite',store=>{
   for(const {id,bytes} of entries)store.put({bytes},id);
  });
 }catch{throw Error('La police personnalisée n’a pas pu être enregistrée sur cet appareil. Le brouillon est conservé.');}
 for(const font of entries)font.stored=true;
}
function clearMonthTitleFonts(edit){
 if(!edit?.seasonalFonts)return;
 for(const [id,font] of edit.seasonalFonts){
  if(font.stored)continue;
  document.fonts.delete(monthTitleLoadedFonts.get(id));
  monthTitleLoadedFonts.delete(id);
  monthTitleFontJobs.delete(id);
 }
 edit.seasonalFonts.clear();
}

/* Extend the real font weights with optical steps for single-weight faces. */
let monthTitleContour;
function applyMonthTitleWeight(element,settings){
 // The bold option should still allow a fine stroke at the bottom of the scale.
 const boldBoost=settings.bold?20+Math.min(130,Math.max(0,settings.weight-100)*.29):0;
 const effective=settings.weight+boldBoost;
 const maxNative=settings.font==='dancing-script'?700:400;
 const native=Math.min(maxNative,Math.max(400,effective));
 const naturalFine=monthTitleNaturalFineFonts.has(settings.font);
 // A naturally fine face can stay on its original vector outline at the low end.
 const stroke=(naturalFine?Math.min(effective,400)*.0025+Math.max(0,effective-400)*.010:
  (effective-native)*.010)*settings.fontSize/100;
 element.style.fontWeight=native;
 element.style.webkitTextStrokeWidth=Math.max(0,stroke)+'px';
 element.style.webkitTextStrokeColor='currentColor';
 if(naturalFine||effective>=400){element.style.filter='';return;}

 // Narrow the outline relative to coverage nearby. A lower threshold at sparse
 // points retains the hairlines without layering a second, transparent outline.
 if(!monthTitleContour){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('width','0');svg.setAttribute('height','0');svg.setAttribute('aria-hidden','true');
  svg.style.position='absolute';
  svg.innerHTML='<filter id="month-title-thinner" color-interpolation-filters="sRGB">'+
   '<feGaussianBlur in="SourceAlpha" result="edge"></feGaussianBlur>'+
   '<feMorphology in="edge" operator="dilate" radius="1" result="local-coverage"></feMorphology>'+
   '<feComponentTransfer in="local-coverage" result="local-threshold"><feFuncA type="gamma" exponent="1.2"></feFuncA></feComponentTransfer>'+
   '<feComposite in="edge" in2="local-threshold" operator="arithmetic" k2="1" result="trimmed-edge"></feComposite>'+
   '<feComponentTransfer in="trimmed-edge" result="contour"><feFuncA type="linear" slope="48" intercept="-.06"></feFuncA></feComponentTransfer>'+
   '<feComposite in="SourceGraphic" in2="contour" operator="in"></feComposite></filter>';
  element.parentElement.append(svg);
  monthTitleContour={
   edge:svg.querySelector('feGaussianBlur'),
   threshold:svg.querySelector('feComposite[operator=arithmetic]')
  };
 }
 const strength=(400-Math.max(100,effective))/300;
 // Smaller glyphs have less room for additional trimming without breaking joins.
 const extraFine=Math.max(0,100-effective)/100*Math.min(1,.58+settings.fontSize/270);
 const blur=Math.max(.45,settings.fontSize*.022);
 monthTitleContour.edge.setAttribute('stdDeviation',String(blur));
 monthTitleContour.threshold.setAttribute('k3',String(-(.48+.42*strength+.052*extraFine)));
 element.style.filter='url(#month-title-thinner)';
}
