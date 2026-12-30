function orderedFamilyPeople(){const order=[...new Set([...(data.profileOrder||[]),...people.map(p=>p[0])])];return order.map(id=>people.find(p=>p[0]===id)).filter(Boolean)}
/* Profils visibles à table, photos personnelles et zone d'idées. */
function familyImage(id){const src=data.profileAvatars?.[id];return typeof src==='string'&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(src)?src:null}
function familyAvatarMarkup(id){const src=familyImage(id);return src?'<img class="family-avatar-image" src="'+esc(src)+'" alt="">':people.find(p=>p[0]===id)?.[1]||'👤'}
window.BazarFamilyAvatars={markup:familyAvatarMarkup};
function chooseFamilyProfile(id){if(!people.some(p=>p[0]===id))return;const old=data.profile;data.profile=id;if(!save()){data.profile=old;return}render()}
function renderFamilyProfiles(){const bar=$('#familyProfiles');if(!bar)return;bar.innerHTML=orderedFamilyPeople().map(([id])=>'<button type="button" class="family-profile-button '+(data.profile===id?'selected':'')+'" data-user-profile="'+esc(id)+'" aria-pressed="'+(data.profile===id)+'" aria-label="Choisir le profil '+esc(displayName(id))+'" title="'+esc(displayName(id))+'"><span class="family-profile-face">'+familyAvatarMarkup(id)+'</span><small>'+esc(displayName(id))+'</small></button>').join('');bar.querySelectorAll('[data-user-profile]').forEach(b=>b.onclick=()=>chooseFamilyProfile(b.dataset.userProfile))}
async function readFamilyPhoto(file,{maxSide=160,square=true,asBlob=false,preserveAlpha=false}={}){
 const formats=['image/png','image/jpeg','image/webp','image/gif'];
 if(asBlob)formats.push('image/avif','image/heic','image/heif');
 if(!file||!formats.includes(file.type))throw Error('Choisis une image PNG, JPEG ou WebP.');
 const maxMB=asBlob?20:8;
 if(file.size>maxMB*1024*1024)throw Error('Choisis une image de moins de '+maxMB+' Mo.');
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;
  try{await image.decode();}catch{throw Error('Cette image ne peut pas être ouverte.');}
  const {naturalWidth:w,naturalHeight:h}=image,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx||!w||!h)throw Error('Image non prise en charge.');
  if(square){
   const side=Math.min(w,h);
   canvas.width=canvas.height=maxSide;
   ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,maxSide,maxSide);
  }else{
   const scale=Math.min(1,maxSide/Math.max(w,h));
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
  }
  if(!asBlob)return square?canvas.toDataURL('image/png'):canvas.toDataURL('image/webp',.85);
  const encode=type=>new Promise(resolve=>canvas.toBlob(resolve,type,.85));
  const webp=await encode('image/webp');
  if(webp?.type==='image/webp')return webp;
  if(preserveAlpha){const png=await encode('image/png');if(png?.type==='image/png')return png;}
  const jpeg=await encode('image/jpeg');
  if(jpeg?.type==='image/jpeg')return jpeg;
  throw Error('Cette image ne peut pas être optimisée.');
 }finally{URL.revokeObjectURL(url);}
}
function familyAvatarSettings(){modal('<h2>Avatars de la famille</h2><div class="family-avatar-settings">'+orderedFamilyPeople().map(([id])=>'<div class="family-avatar-row"><span class="family-settings-face">'+familyAvatarMarkup(id)+'</span><strong>'+esc(displayName(id))+'</strong><label class="family-file-choice">Changer l’image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-family-file="'+esc(id)+'" hidden></label>'+(familyImage(id)?'<button type="button" data-family-reset="'+esc(id)+'">Avatar provisoire</button>':'')+'</div>').join('')+'</div>');document.querySelectorAll('[data-family-file]').forEach(input=>input.onchange=async()=>{const id=input.dataset.familyFile,file=input.files?.[0];if(!file)return;try{const photo=await readFamilyPhoto(file),previous=data.profileAvatars?.[id];data.profileAvatars??={};data.profileAvatars[id]=photo;if(!save()){if(previous)data.profileAvatars[id]=previous;else delete data.profileAvatars[id];return}render();familyAvatarSettings()}catch(err){toast(err.message)}});document.querySelectorAll('[data-family-reset]').forEach(button=>button.onclick=()=>{delete data.profileAvatars[button.dataset.familyReset];save();render();familyAvatarSettings()})}
const settingsBeforeFamily=$('#settings').onclick;
$('#settings').onclick=()=>{settingsBeforeFamily();const button=document.createElement('button');button.type='button';button.textContent='Avatars de la famille';button.onclick=familyAvatarSettings;$('#dialog').appendChild(button)};
const profilePromptBeforeFamily=profiles;
profiles=function(){if(page==='À table !'){toast('Choisis ton avatar en haut à droite.');$('#familyProfiles [data-user-profile]')?.focus()}else profilePromptBeforeFamily()};
const notebookEntriesBeforeFamily=notebookEntries;
notebookEntries=function(){return notebookEntriesBeforeFamily().map(n=>({...n,avatar:n.id==='book-maman'?familyAvatarMarkup('GG'):people.some(p=>p[0]===n.id)?familyAvatarMarkup(n.id):n.avatar}))};
/* Les filtres restent déplaçables ; leur suppression se fait dans le gestionnaire. */
decorateCategories=function(){document.querySelectorAll('[data-filter]').forEach(button=>{if(button.dataset.filter==='Toutes')return;const wrapper=document.createElement('span');wrapper.className='category-edit';Object.assign(wrapper.dataset,{organizeType:'recipe-category',organizeId:button.dataset.filter});button.replaceWith(wrapper);wrapper.appendChild(button)});bindOrganizing()};
const renderBeforeFamily=render;
render=function(){renderBeforeFamily();renderFamilyProfiles()};
renderAfterBoot();
