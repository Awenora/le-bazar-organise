const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const displayName=n=>n==='GG'?'Maman':n==='Phil'?'Papa':n;
const people=[['GG','👩🏻'],['Phil','🧔🏻'],['Emily','👩🏽'],['Jérémy','👨🏻'],['Audrey','👩🏼'],['Hailey','👧🏻']];
const photos=['photo-1574894709920-11b28e7367e3','photo-1528735602780-2552fd46c7af','photo-1512621776951-a57141f2eefd','photo-1473093226795-af9932fe5856','photo-1547592180-85f173990554','photo-1513104890138-7c749659a591','photo-1540189549336-e6e99c3679fe','photo-1511690743698-d9d85f2fbf38'];
const names=['Lasagnes maison','Croque-monsieur','Salade du jardin','Pâtes au pesto','Soupe de potiron','Pizza maison','Légumes rôtis','Riz sauté'];
const ingredients=[['500 g de pâtes à lasagnes','500 g de tomates concassées','400 g de viande hachée','500 ml de béchamel','100 g de fromage râpé'],['8 tranches de pain de mie','4 tranches de jambon','200 ml de béchamel','100 g de fromage râpé'],['1 salade','3 tomates','1 concombre','3 c. à soupe d’huile d’olive'],['400 g de pâtes','100 g de pesto','50 g de parmesan'],['800 g de potiron','1 oignon','750 ml de bouillon'],['1 pâte à pizza','150 g de sauce tomate','150 g de mozzarella'],['2 courgettes','3 carottes','2 c. à soupe d’huile d’olive'],['300 g de riz','200 g de petits pois','2 carottes','2 œufs']];
const initial={version:1,householdId:'famille',profile:null,categories:['Plats','Rapide','Végétarien','Soupes'],recipes:names.map((name,i)=>({id:'r'+i,name,photo:'https://images.unsplash.com/'+photos[i]+'?auto=format&fit=crop&w=600&q=80',categories:i===4?['Soupes','Végétarien']:i===1?['Plats','Rapide']:['Plats',...(i>1&&i!==5?['Végétarien']:[])],ingredients:ingredients[i],portions:4,steps:i===0?['Préparer la sauce tomate et faire revenir la viande.','Préparer la béchamel. Garder le surplus pour les croques du soir.','Alterner pâtes, sauce et béchamel dans un plat.','Parsemer de fromage et cuire environ 35 minutes à 180 °C.']:i===1?['Garnir le pain avec le jambon et la béchamel.','Refermer, couvrir de béchamel et de fromage.','Faire gratiner environ 15 minutes à 180 °C.']:['Préparer et découper les ingrédients.','Assembler ou faire cuire selon le plat, puis assaisonner.','Vérifier la cuisson et servir.'],notes:'Recette de démonstration à adapter aux habitudes de la famille.',source:'',favorites:[]})),plans:{},feedback:{}};
let data;try{data=window.BazarCloud?.initialData?structuredClone(window.BazarCloud.initialData):JSON.parse(localStorage.getItem('bazar-organise-v1'))||structuredClone(initial)}catch{data=structuredClone(initial)}
let today=new Date(),month=new Date(today.getFullYear(),today.getMonth(),1),week=monday(today),page='À table !',tab='Cette semaine',query='',filter='Toutes';
const datekey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function monday(d){let n=new Date(d.getFullYear(),d.getMonth(),d.getDate());n.setDate(n.getDate()-(n.getDay()+6)%7);return n}
function add(d,n){let r=new Date(d);r.setDate(r.getDate()+n);return r}
const fmt=(d,options)=>d.toLocaleDateString('fr-FR',options),recipe=id=>data.recipes.find(r=>r.id===id),avatar=n=>window.BazarFamilyAvatars?window.BazarFamilyAvatars.markup(n):(people.find(p=>p[0]===n)?.[1]||'👤'),cook=d=>['Phil','GG','Emily','GG','Jérémy','GG','Audrey'][new Date(d+'T12:00:00').getDay()];
let localSaveFailed=false,unsavedNotice;
function hasUnsavedChanges(){
 const cloud=window.BazarCloud;
 return cloud?.hasUnsavedLocal?cloud.hasUnsavedLocal():localSaveFailed;
}
function confirmUnsavedExit(event){
 if(!hasUnsavedChanges())return;
 event.preventDefault();
 event.returnValue='';
}
function refreshUnsavedNotice(){
 if(!hasUnsavedChanges()){
  unsavedNotice?.remove();
  removeEventListener('beforeunload',confirmUnsavedExit);
  return;
 }
 addEventListener('beforeunload',confirmUnsavedExit);
 if(!unsavedNotice){
  unsavedNotice=document.createElement('section');
  unsavedNotice.className='unsaved-changes';
  unsavedNotice.setAttribute('aria-label','Sauvegarde en attente');
  unsavedNotice.innerHTML='<p role="alert"><strong>Modification non enregistrée.</strong> Elle est encore dans cet onglet. Exporte une copie avant de fermer la page.</p><div class="unsaved-changes-actions"><button type="button" data-unsaved-export>Exporter la copie de secours</button><button type="button" data-unsaved-retry>Réessayer l’enregistrement</button></div>';
  unsavedNotice.querySelector('[data-unsaved-export]').onclick=()=>$('#export').click();
  unsavedNotice.querySelector('[data-unsaved-retry]').onclick=()=>{save();refreshUnsavedNotice();};
 }
 const dialog=$('#dialog'),target=dialog.open?dialog:document.body;
 if(unsavedNotice.parentElement!==target)target.prepend(unsavedNotice);
}
$('#dialog').addEventListener('close',refreshUnsavedNotice);
function save(){
 try{
  localStorage.setItem('bazar-organise-v1',JSON.stringify(data));
  localSaveFailed=false;
  if(unsavedNotice?.isConnected||hasUnsavedChanges())refreshUnsavedNotice();
  return true;
 }catch(error){
  localSaveFailed=true;
  queueMicrotask(refreshUnsavedNotice);
  toast(error.name==='QuotaExceededError'?'Espace de sauvegarde du navigateur plein. Exportez vos données.':'Enregistrement impossible : exportez vos données.');
  return false;
 }
}
if(!Object.keys(data.plans).length&&!localStorage.getItem('bazar-organise-v1')){for(let i=0;i<7;i++){if(i!==2){let k=datekey(add(week,i));data.plans[k]={midi:{recipeId:'r'+i,cook:cook(k),participants:[],note:''}}}}let k=datekey(week);data.plans[k].soir={recipeId:'r1',cook:cook(k),participants:[],note:'Utiliser le surplus de béchamel du midi.'};save()}
function toast(t){$('#toast').textContent=t;$('#toast').style.display='block';setTimeout(()=>$('#toast').style.display='none',4500)}
function modal(html){$('#dialog').innerHTML='<button class="close" aria-label="Fermer">✕</button>'+html;$('#dialog .close').onclick=()=>$('#dialog').close();if(!$('#dialog').open)$('#dialog').showModal();if(unsavedNotice)queueMicrotask(refreshUnsavedNotice)}
function historyPicker(){
let year=month.getFullYear();modal('<h2>Consulter un mois</h2><form id="monthChoice"><label class="field">Année<input type="number" id="historyYear" min="1900" max="2200" value="'+year+'" required></label><label class="field">Mois<select id="historyMonth">'+Array.from({length:12},(_,i)=>'<option value="'+i+'" '+(i===month.getMonth()?'selected':'')+'>'+fmt(new Date(year,i,1),{month:'long'})+'</option>').join('')+'</select></label><button class="primary">Ouvrir le planning</button><button type="button" id="historyCurrent">Mois actuel</button></form>');$('#monthChoice').onsubmit=e=>{e.preventDefault();let y=Number($('#historyYear').value),m=Number($('#historyMonth').value);if(!Number.isInteger(y)||y<1900||y>2200||m<0||m>11)return;month=new Date(y,m,1);page='À table !';$('#dialog').close();render()};$('#historyCurrent').onclick=()=>{month=new Date(today.getFullYear(),today.getMonth(),1);week=monday(today);page='À table !';$('#dialog').close();render()};
}
function profiles(){let select=$('#profile');select.focus?.();toast('Choisis ton profil dans le menu en haut à droite.');try{select.showPicker?.()}catch{}}
function alignHeaderWithCalendar(){if(typeof requestAnimationFrame!=='function')return;requestAnimationFrame(()=>{const calendar=$('#calendar'),brand=document.querySelector('header .brand'),header=document.querySelector('header'),tools=$('#plannerTools');if(!calendar?.getClientRects().length||!brand?.getBoundingClientRect||!header?.getBoundingClientRect)return;const rect=calendar.getBoundingClientRect(),head=header.getBoundingClientRect(),thursday=calendar.querySelector?.('.weekday:nth-child(4)')?.getBoundingClientRect(),titleWidth=brand.getBoundingClientRect().width,center=thursday?thursday.left+thursday.width/2:rect.left+rect.width/2;document.body.style.setProperty('--calendar-left',rect.left+'px');document.body.style.setProperty('--calendar-center',(center-head.left)+'px');document.body.style.setProperty('--calendar-width',rect.width+'px');const ideas=$('#parkingZone');if(ideas?.getBoundingClientRect)document.body.style.setProperty('--ideas-top',ideas.getBoundingClientRect().top+'px');if(tools?.getBoundingClientRect)document.body.style.setProperty('--ideas-offset',(rect.left-tools.getBoundingClientRect().left)+'px');document.body.style.setProperty('--nav-space',Math.max(60,center-titleWidth/2-rect.left-14)+'px');document.body.style.setProperty('--header-top',head.top+'px')})}
if(typeof window.addEventListener==='function')window.addEventListener('resize',alignHeaderWithCalendar);

function applyGlobalTheme(){document.body.classList.add('image-month');document.body.classList.toggle('october-view',month.getMonth()===9)}
function render(){applyGlobalTheme();document.body.classList.toggle('planning-view',page==='À table !'); $('#globalNav').innerHTML=['À table !','Recettes','Courses','Réserves','Catalogue','Carnets'].map(n=>`<button class="${page===n?'active':''}" data-page="${n}" ${page===n?'aria-current="page"':''}>${n==='À table !'?'À TABLE !':n}</button>`).join('');$('#profile').innerHTML='<option value="">Choisir mon profil</option>'+people.map(([id,a])=>'<option value="'+esc(id)+'" '+(data.profile===id?'selected':'')+'>'+a+' '+esc(displayName(id))+'</option>').join('');document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{if(b.dataset.page==='Historique'){historyPicker();return}page=b.dataset.page;query='';filter='Toutes';render()});if(page==='À table !')planning();else if(page==='Recettes')catalogPage();else if(page==='Carnets')notebooks();else if(page==='Courses')shopping();else if(page==='Réserves')reserves();else if(page==='Catalogue')window.BazarCataloguePage?.render();else placeholder();}
function renderAfterBoot(){if(!window.BazarCloud?.booting)render();}
const phoneAppearanceLocked = window.BAZAR_PHONE??(matchMedia('(max-width:950px)').matches&&(new URLSearchParams(location.search).get('affichage') === 'telephone'
  || navigator.userAgentData?.mobile === true
  || /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) <= 600)));
document.documentElement.classList.toggle('phone-appearance-locked', phoneAppearanceLocked);
let phonePlanningMonth=false;
function setPhonePlanningView(nextTab,showMonth=false){
 tab=nextTab;
 phonePlanningMonth=showMonth;
 render();
 $('#main').scrollTop=0;
}
function planning(){
document.body.classList.add('planning-view');
$('#main').innerHTML='<div class="layout'+(phoneAppearanceLocked?' phone-planning':'')+(phoneAppearanceLocked&&phonePlanningMonth?' phone-planning-month':'')+'">'+(phoneAppearanceLocked?'<nav class="phone-planning-nav" aria-label="Affichage du planning"><button type="button" id="phonePlanningWeek" aria-pressed="'+(!phonePlanningMonth&&tab==='Cette semaine')+'">Cette semaine</button><button type="button" id="phonePlanningMonth" aria-pressed="'+phonePlanningMonth+'">Mois</button><button type="button" id="phonePlanningRecipes" aria-pressed="'+(!phonePlanningMonth&&tab==='Recettes')+'">Recettes</button></nav>':'')+'<section class="panel month-panel"><button class="month-arrow month-previous" id="previousMonth" aria-label="Mois précédent" title="Mois précédent">‹</button><button class="month-arrow month-next" id="nextMonth" aria-label="Mois suivant" title="Mois suivant">›</button><div class="calendar" id="calendar"></div></section><aside class="panel side-panel"><div class="tabs"><button id="weekly" class="'+(tab==='Cette semaine'?'active':'')+'">Cette semaine</button><button id="recipes" class="'+(tab==='Recettes'?'active':'')+'">Recettes</button></div><div id="side" class="'+(tab==='Recettes'?'catalog-side':'weekly-side')+'"></div></aside><div class="planner-tools" id="plannerTools"></div></div>';
if(!phoneAppearanceLocked||phonePlanningMonth)calendar();
alignHeaderWithCalendar();
if(phoneAppearanceLocked){
 $('#phonePlanningWeek').onclick=()=>setPhonePlanningView('Cette semaine');
 $('#phonePlanningMonth').onclick=()=>setPhonePlanningView('Cette semaine',true);
 $('#phonePlanningRecipes').onclick=()=>setPhonePlanningView('Recettes');
}
$('#previousMonth').onclick=()=>changeMonth(-1);$('#nextMonth').onclick=()=>changeMonth(1);$('#weekly').onclick=()=>{tab='Cette semaine';render()};$('#recipes').onclick=()=>{tab='Recettes';render()};if(!phoneAppearanceLocked||!phonePlanningMonth){tab==='Cette semaine'?weekly():catalog($('#side'));}bindMealMoves();plannerTools();
}
function changeMonth(delta){month=new Date(month.getFullYear(),month.getMonth()+delta,1);render()}
function calendar(){
if(phoneAppearanceLocked&&!phonePlanningMonth)return;
let html=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'].map(n=>'<div class="weekday"'+(phoneAppearanceLocked?' aria-label="'+n+'"':'')+'>'+(phoneAppearanceLocked?n.slice(0,3):n)+'</div>').join('');

const offset=(month.getDay()+6)%7,count=new Date(month.getFullYear(),month.getMonth()+1,0).getDate(),rows=Math.ceil((offset+count)/7);
for(let i=0;i<offset;i++)html+='<div class="outside" aria-hidden="true"></div>';
for(let day=1;day<=count;day++){
 const d=new Date(month.getFullYear(),month.getMonth(),day),k=datekey(d),entries=planningEntries(k),meals=entries.slice(0,2);
 const more=entries.length-meals.length;
 const badge=more?`<button type="button" class="day-more" data-planning-day="${k}" title="Voir les ${entries.length} recettes du jour" aria-label="Voir les ${entries.length} recettes du ${fmt(d,{day:'numeric',month:'long'})}">+${more}</button>`:'';
 const earlier=data.plans[k]||{},vacantEvening=earlier.soir&&!earlier.soir.recipeId&&meals.length<2;
 if(!meals.length)meals.push(['midi',earlier.midi]);
 if(vacantEvening)meals.push(['soir',earlier.soir]);
 html+=`<div class="day ${meals.length>1?'split-day':''} ${k===datekey(today)?'current':''} ${d>=week&&d<add(week,7)?'thisweek':''}" data-drop="${k}"><div class="dayhead"><b ${k===datekey(today)?'aria-current="date"':''}>${day}</b>${badge}</div><div class="day-meals">${meals.map(([slot,meal])=>dayMeal(k,slot,meal)).join('')}</div><button type="button" class="evening" data-planning-add="${k}" aria-haspopup="menu" aria-label="Ajouter une recette le ${fmt(d,{day:'numeric',month:'long'})}">＋</button></div>`;
}
for(let i=offset+count;i<rows*7;i++)html+='<div class="outside" aria-hidden="true"></div>';
const cal=$('#calendar');
if(phoneAppearanceLocked){
 let title=$('#phoneMonthTitle');
 if(!title){title=document.createElement('h2');title.id='phoneMonthTitle';cal.before(title);}
 title.textContent=fmt(month,{month:'long',year:'numeric'});
}
cal.innerHTML=html;cal.style.setProperty('--rows',rows);
cal.style.backgroundImage='none';cal.dataset.month=String(month.getMonth()+1);
cal.setAttribute('aria-label',fmt(month,{month:'long',year:'numeric'}));
cal.querySelectorAll('[data-month-recipe]').forEach(button=>button.onclick=()=>openMonthlyRecipe(...button.dataset.monthRecipe.split('|')));
cal.querySelectorAll('[data-month-cook]').forEach(button=>button.onclick=()=>chooseMonthlyCook(...button.dataset.monthCook.split('|')));
bindEdits(cal);
cal.querySelectorAll('[data-remove-evening]').forEach(button=>button.onclick=()=>{
 const date=button.dataset.removeEvening;
 planningChange(()=>delete data.plans[date].soir);
});
}
const planningMeals=window.BazarPlanningMeals;
function planningEntries(date){return planningMeals.entries(data.plans[date]).filter(([,meal])=>recipe(meal.recipeId));}

function dayMeal(date,slot,meal){
 const r=recipe(meal?.recipeId),label=planningMeals.label(slot,meal),key=date+'|'+slot;
 if(!r)return `<div class="meal-slot vacant ${slot==='soir'?'supper':''}" data-target="${key}">
 <button type="button" class="emptyday" ${slot==='soir'?`data-edit="${key}"`:`data-planning-add="${date}" aria-haspopup="menu"`}><span class="meal-period">${esc(label)}</span><span class="drop-prompt">Glisser une recette<br>ou cliquer</span></button>
 ${slot==='soir'?`<button type="button" class="remove-evening" data-remove-evening="${date}" aria-label="Retirer l’emplacement du soir">×</button>`:''}</div>`;
 return `<div class="meal-slot has-recipe ${label==='Soir'?'supper':''}" data-target="${key}">
 <button type="button" class="remove-cross meal-remove" data-remove-meal="${key}" aria-label="Retirer ce repas du planning" title="Retirer du planning">×</button>
 <button type="button" class="meal" draggable="true" data-move="${key}" data-month-recipe="${key}" aria-label="${esc(label?label+' : ':'')}${esc(r.name)}. Ouvrir la recette">${phoneAppearanceLocked||!r.photo?'':`<img src="${esc(r.photo)}" alt="">`}${label?`<span class="meal-period">${esc(label)}</span>`:''}<strong class="meal-title" title="${esc(r.name)}">${esc(r.name)}</strong></button>
 <button type="button" class="photo-cook" data-month-cook="${key}" title="Changer le cuisinier" aria-label="Cuisinier : ${esc(displayName(meal.cook))}. Modifier"><span>${avatar(meal.cook)}</span><small>${esc(displayName(meal.cook))}</small></button></div>`;
}
function openMonthlyRecipe(date,slot){
 const meal=data.plans[date]?.[slot];
 if(!recipe(meal?.recipeId))return;
 openRecipe(meal.recipeId);
 const actions=document.createElement('div');
 actions.className='actions';
 for(const [label,run]of [
  ['Changer le cuisinier',()=>chooseMonthlyCook(date,slot)],
  ['Modifier le repas prévu',()=>editMeal(date,slot)]
 ]){
  const button=document.createElement('button');
  button.type='button';
  button.textContent=label;
  button.onclick=run;
  actions.append(button);
 }
 const dialog=$('#dialog');
 const commands=dialog.querySelector('.rs-primary-actions')||dialog.querySelector('#editRecipe')?.closest('.actions');
 if(commands)commands.after(actions);
 else dialog.append(actions);
}

function chooseMonthlyCook(date,slot){
 const recipeId=data.plans[date]?.[slot]?.recipeId;
 if(!recipe(recipeId))return;
 const initial=data.plans[date][slot].cook;
 modal('<h2>Qui cuisine ?</h2><div class="actions meal-cook-actions">'+people.map(([id])=>
  '<button type="button" data-month-cook-choice="'+esc(id)+'" aria-pressed="'+(initial===id)+'">'+avatar(id)+' '+esc(displayName(id))+'</button>'
 ).join('')+'</div><p class="meal-cook-message" role="status" hidden></p>');
 const choices=[...$('#dialog').querySelectorAll('[data-month-cook-choice]')],message=$('.meal-cook-message');
 const key=CSS.escape(date+'|'+slot);
 function showChoice(id){
  for(const choice of choices)choice.setAttribute('aria-pressed',String(choice.dataset.monthCookChoice===id));
 }
 let pendingCook;
 function showError(text){
  if(message.isConnected&&$('#dialog').open){
   message.hidden=false;message.textContent=text;
  }else toast(text);
 }
 function saveChoice(event){
  if(pendingCook===undefined||event?.type==='visibilitychange'&&document.visibilityState==='visible')return;
  const selected=pendingCook;
  pendingCook=undefined;
  document.removeEventListener('visibilitychange',saveChoice);
  window.removeEventListener('pagehide',saveChoice);
  const meal=data.plans[date]?.[slot];
  if(meal?.recipeId!==recipeId){
   showChoice(meal?.cook);
   showError('Ce repas a changé. Rouvre son choix de cuisinier.');
   return;
  }
  if(selected===meal.cook)return;
  const previous=meal.cook;
  meal.cook=selected;
  const restock=window.BazarAutomaticRestock;
  const saved=restock?.withStockEdit?restock.withStockEdit(null,save):save();
  if(!saved){
   meal.cook=previous;
   showChoice(previous);
   showError('Le changement n’a pas été enregistré. Réessaie.');
   return;
  }
  const name=displayName(selected);
  const calendarButton=document.querySelector('[data-month-cook='+key+']');
  if(calendarButton){
   calendarButton.querySelector('span').innerHTML=avatar(selected);
   calendarButton.querySelector('small').textContent=name;
   calendarButton.setAttribute('aria-label','Cuisinier : '+name+'. Modifier');
  }
  const weekButton=document.querySelector('.week-cook[data-edit='+key+']');
  if(weekButton){
   weekButton.innerHTML=avatar(selected);
   weekButton.title=name;
   weekButton.setAttribute('aria-label','Modifier le repas et le cuisinier : '+name);
  }
 }
 for(const button of choices)button.onclick=()=>{
  const selected=button.dataset.monthCookChoice;
  const wasPending=pendingCook!==undefined;
  message.hidden=true;
  showChoice(selected);
  pendingCook=selected;
  if(wasPending)return;
  document.addEventListener('visibilitychange',saveChoice);
  window.addEventListener('pagehide',saveChoice);
  // Let the selected outline reach the screen before the usual durable save.
  requestAnimationFrame(()=>setTimeout(saveChoice,0));
 };
}

function bindEdits(el){el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editMeal(...b.dataset.edit.split('|')))}

function weekly(){
 let html='<div class="toolbar weeknav"><button id="prevweek" aria-label="Semaine précédente">‹</button><span>'+fmt(week,{day:'numeric',month:'short'})+' — '+fmt(add(week,6),{day:'numeric',month:'short'})+'</span><button id="nextweek" aria-label="Semaine suivante">›</button></div><div class="week-list">';
 for(let i=0;i<7;i++){
  const d=add(week,i),k=datekey(d),meals=planningEntries(k);
  html+=`<div class="weekrow ${meals.length?'':'week-empty'} ${k===datekey(today)?'week-current':''}" data-week-drop="${k}"><div class="date" ${k===datekey(today)?'aria-current="date"':''}>${fmt(d,{weekday:'short'}).replace('.','')}<br><b>${d.getDate()}</b>${meals.length?`<button type="button" class="week-add-evening" data-planning-add="${k}" aria-label="Ajouter une recette le ${fmt(d,{day:'numeric',month:'long'})}">＋</button>`:''}</div><div class="week-dishes">`;
  for(const [slot,m] of meals){
   const r=recipe(m.recipeId),period=planningMeals.label(slot,m),label=meals.length===1&&period==='Midi'?'':period;
   const id=k+'|'+slot,f=data.feedback[id]||{likes:[],comments:[]},liked=f.likes.includes(data.profile);
   html+=`<div class="weekmeal" draggable="true" data-target="${id}" data-move="${id}"><button class="week-cook" data-edit="${id}" aria-label="Modifier le repas et le cuisinier : ${esc(displayName(m.cook))}" title="${esc(displayName(m.cook))}">${avatar(m.cook)}</button><img ${phoneAppearanceLocked?'loading="lazy" decoding="async" ':''}src="${esc(r.photo)}" alt=""><button class="link" data-open="${r.id}"><strong>${esc(r.name)}</strong>${label?`<small>${esc(label)}</small>`:''}</button><button class="heart ${liked?'liked':''}" data-feedback="${id}" aria-label="Likes et commentaires pour ${esc(r.name)}" title="${esc(f.likes.map(displayName).join(', ')||'Aucun like')}">${liked?'♥':'♡'}<small>${f.likes.length||''}</small></button><button class="edit-dots" data-edit="${id}" aria-label="Modifier ${esc(r.name)}">≡</button><button type="button" class="remove-cross week-remove" data-remove-meal="${id}" aria-label="Retirer ce repas du semainier" title="Retirer du planning">×</button></div>`;
  }
  if(!meals.length)html+=`<button type="button" class="empty-week" data-planning-add="${k}"><span>${avatar(cook(k))}</span>＋ Ajouter un plat</button>`;
  html+='</div></div>';
 }
 $('#side').innerHTML=html+'</div>';
 $('#prevweek').onclick=()=>{week=add(week,-7);render()};$('#nextweek').onclick=()=>{week=add(week,7);render()};
 bindOpen($('#side'));bindEdits($('#side'));
 document.querySelectorAll('[data-feedback]').forEach(b=>b.onclick=()=>feedback(...b.dataset.feedback.split('|')));
}
/* Repas libre (restaurant, restes, chez des amis…) : une entrée sans ingrédient, donc aucune course,
   cachée de la liste des Recettes. Elle réutilise tout le calendrier existant (déplacement, historique, avis). */
function freeMealRecipe(name,pauseCuisine=false){
 const label=name.trim().replace(/\s+/g,' '),same=x=>x.freeMeal&&!x.pauseCuisine&&x.name.toLocaleLowerCase('fr')===label.toLocaleLowerCase('fr');
 let found=pauseCuisine?null:data.recipes.find(same);
 if(!found){found={id:'free-meal-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),name:label,notes:'',photo:'',steps:[],source:'',portions:4,favorites:[],categories:[],ingredients:[],freeMeal:true,...(pauseCuisine?{pauseCuisine:true}:{})};data.recipes.push(found)}
 return found.id;
}
function editMeal(k,slot,preselect){
let existing=data.plans[k]?.[slot],selected=preselect||existing?.recipeId;
modal(`<h2>${fmt(new Date(k+'T12:00:00'),{weekday:'long',day:'numeric',month:'long'})}</h2><form id="mealform"><label class="field">Le plat<select id="mealrecipe"><option value="">Choisir une recette</option>${data.recipes.filter(r=>!r.freeMeal||r.pauseCuisine&&(!r.pauseCuisineArchived||r.id===existing?.recipeId)).map(r=>`<option value="${r.id}" ${selected===r.id?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label><label class="field">Ou repas libre<input id="mealfree" type="text" autocomplete="off" placeholder="McDonald’s, restaurant, restes, chez des amis…" value="${esc(recipe(selected)?.freeMeal&&!recipe(selected).pauseCuisine?recipe(selected).name:'')}"><small class="muted">Aucune course n’est créée pour un repas libre.</small></label><div id="duplicate" class="notice" hidden></div><section id="mealIngredients"></section><details class="meal-options"><summary>${avatar(existing?.cook||cook(k))} ${esc(displayName(existing?.cook||cook(k)))} · Modifier les détails</summary><label class="field">Qui cuisine ?<select id="mealcook">${people.map(([n])=>`<option value="${n}" ${(existing?.cook||cook(k))===n?'selected':''}>${displayName(n)}</option>`).join('')}</select></label><label class="field">Note<textarea id="mealnote" rows="2">${esc(existing?.note||'')}</textarea></label><fieldset class="participants"><legend>Qui sera à table ?</legend>${people.map(([n,a])=>`<label><input type="checkbox" data-participant="${n}" ${existing?.participants?.includes(n)?'checked':''}> ${a} ${displayName(n)}</label>`).join('')}</fieldset></details><div class="actions">${existing?'<button type="button" id="moveMeal">Déplacer ce repas</button><button type="button" id="parkMeal">Des idées</button><button type="button" id="trashMeal">Corbeille</button>':''}<button class="primary" type="submit">Valider le plat</button>${existing?'<button type="button" id="remove">Retirer ce repas</button>':''}</div></form>`);
if($('#moveMeal'))$('#moveMeal').onclick=()=>moveDialog(k,slot);if($('#parkMeal'))$('#parkMeal').onclick=()=>{$('#dialog').close();parkPayload('meal:'+k+'|'+slot)};if($('#trashMeal'))$('#trashMeal').onclick=()=>{$('#dialog').close();trashPayload('meal:'+k+'|'+slot)};let choices={};function preview(){let rid=$('#mealrecipe').value,r=recipe(rid);let found=Object.entries(data.plans).some(([d,p])=>d.slice(0,7)===k.slice(0,7)&&Object.entries(p).some(([s,m])=>(d!==k||s!==slot)&&m.recipeId===rid));$('#duplicate').hidden=!found;$('#duplicate').textContent='Attention : ce plat est déjà prévu ce mois-ci.';
$('#mealIngredients').innerHTML=r&&!r.freeMeal?'<h3>Ingrédients · '+r.portions+' portions</h3><span class="muted">Cocher = déjà en stock</span><div class="ingredient-list">'+r.ingredients.map((text,i)=>{let key=ingredientKey(text),inStock=Object.hasOwn(choices,key)?choices[key]:!!data.stock?.[key];return '<label class="ingredient-row"><input type="checkbox" data-stock-index="'+i+'" '+(inStock?'checked':'')+'><span>'+esc(text)+'</span><small>'+(inStock?'✓ En stock':'À acheter')+'</small></label>'}).join('')+'</div>':'';
document.querySelectorAll('[data-stock-index]').forEach(box=>box.onchange=()=>{choices[ingredientKey(r.ingredients[+box.dataset.stockIndex])]=box.checked;box.closest('label').querySelector('small').textContent=box.checked?'✓ En stock':'À acheter'})}
const recipeSelect=$('#mealrecipe');
recipeSelect.onchange=preview;
const recipeSearch=document.createElement('input');
recipeSearch.id='mealRecipeSearch';
recipeSearch.type='search';
recipeSearch.placeholder='Rechercher une recette…';
recipeSearch.setAttribute('aria-label','Le plat');
const recipeName=()=>recipeSelect.value?recipeSelect.selectedOptions[0]?.textContent||'':'';
recipeSearch.value=recipeName();
recipeSelect.before(recipeSearch);
recipeSelect.hidden=true;
recipeSearch.labels[0].htmlFor=recipeSearch.id;
const availableRecipes=[...recipeSelect.options].filter(option=>option.value)
 .map(option=>({id:option.value,name:option.textContent}));
recipeSelect.addEventListener('change',()=>{recipeSearch.value=recipeName();});
catalogueProductInput(recipeSearch,{
 inline:true,showOnFocus:true,
 search:value=>window.BazarCatalogueFamille.searchProducts(availableRecipes,value),
 choose:choice=>{
  recipeSelect.value=choice.id;
  $('#mealfree').value='';
  recipeSelect.dispatchEvent(new Event('change'));
 }
});
preview();
const form=$('#mealform');
form.onsubmit=e=>{
 e.preventDefault();
 const selectedRecipe=$('#mealrecipe').value,freeName=$('#mealfree').value.trim();
 if(!freeName&&recipeSearch.value.trim()!==recipeName().trim()){
  toast('Choisis la recette dans les résultats');recipeSearch.focus();return;
 }
 if(!freeName&&!recipe(selectedRecipe)){toast('Choisis une recette ou écris un repas libre');return;}
 const portions=Number($('#rsMealPortions')?.value);
 const period=String($('#rsMealSlot')?.value??planningMeals.label(slot,existing)).trim().slice(0,60);
 const fields=['plans','feedback','stock',...(freeName?['recipes']:[])];
 let added;
 const saved=planningChange(()=>{
  const rid=freeName?freeMealRecipe(freeName):selectedRecipe;
  const r=recipe(rid),day=data.plans[k]??={},unchanged=existing?.recipeId===rid;
  if(!r.freeMeal){
   data.stock??={};
   for(const [key,value] of Object.entries(choices))data.stock[key]=value;
  }
  added={...(unchanged?existing:{}),recipeId:rid,period,
   portions:Number.isFinite(portions)&&portions>0?portions:r.portions,
   cook:$('#mealcook').value,note:$('#mealnote').value,
   participants:[...form.querySelectorAll('[data-participant]:checked')].map(el=>el.dataset.participant)};
  if(!r.freeMeal&&form.bazarReplacements)added.ingredientReplacements=structuredClone(form.bazarReplacements);
  if(!r.freeMeal&&form.bazarShoppingStores)added.shoppingStores=structuredClone(form.bazarShoppingStores);
  if(existing?.recipeId){
   if(Number.isFinite(existing.position))added.position=existing.position;
   day[slot]=added;
  }else planningMeals.insert(day,slot,added,planningMeals.beforePeriod(day,period));
  if(!unchanged)delete data.feedback[k+'|'+slot];
 },null,fields);
 if(saved){$('#dialog').close();toast(recipe(added.recipeId).freeMeal?'Repas ajouté au planning':'Plat enregistré · courses mises à jour');}
};
if($('#remove'))$('#remove').onclick=()=>{removePlannedMeal(k+'|'+slot);$('#dialog').close();};
}
function planningChange(change,message,fields=['plans','feedback']){
 const previous=fields.map(key=>[key,structuredClone(data[key])]);
 change();
 if(!save()){
  for(const [key,value] of previous){if(value===undefined)delete data[key];else data[key]=value;}
  return false;
 }
 render();
 if(message)toast(message);
 return true;
}
function moveMeal(from,slot,to,before){
 const meal=data.plans[from]?.[slot];
 if(!meal?.recipeId)return false;
 if(from===to){
  const slots=planningEntries(from).map(([id])=>id);
  if(slot===before||slots[slots.indexOf(slot)+1]===(before||undefined))return true;
 }
 return planningChange(()=>{
  if(from===to){planningMeals.insert(data.plans[from],slot,meal,before);return;}
  const target=data.plans[to]??={};
  const moved=target[slot]?.recipeId?planningMeals.newSlot():slot;
  planningMeals.insert(target,moved,{...meal,period:planningMeals.label(slot,meal)},before);
  delete data.plans[from][slot];
  const oldKey=from+'|'+slot,newKey=to+'|'+moved;
  if(data.feedback[oldKey])data.feedback[newKey]=data.feedback[oldKey];else delete data.feedback[newKey];
  delete data.feedback[oldKey];
 },from===to?'Ordre enregistré':'Repas déplacé');
}
function moveDialog(from,slot,to=from){
 modal('<h2>Déplacer le repas</h2><form id="moveForm"><label class="field">Jour<input id="moveDate" type="date" value="'+to+'" required></label><label class="field">Position<select id="movePosition"></select></label><button class="primary">Déplacer</button></form>');
 const date=$('#moveDate'),position=$('#movePosition');
 const draw=()=>{
  const options=planningEntries(date.value).filter(([id])=>date.value!==from||id!==slot);
  position.innerHTML=options.map(([id,m])=>'<option value="'+esc(id)+'">Avant '+esc(recipe(m.recipeId).name)+'</option>').join('')+'<option value="">En dernier</option>';
  position.value='';
 };
 draw();
 date.onchange=draw;
 $('#moveForm').onsubmit=e=>{e.preventDefault();if(date.value&&moveMeal(from,slot,date.value,position.value))$('#dialog').close();};
}
function scheduleRecipe(date,id,before){
 const r=recipe(id);
 if(!r)return false;
 const duplicate=!r.pauseCuisine&&Object.entries(data.plans).some(([day,meals])=>day.slice(0,7)===date.slice(0,7)&&planningMeals.entries(meals).some(([,m])=>m.recipeId===id));
 return planningChange(()=>{
  const day=data.plans[date]??={};
  planningMeals.insert(day,planningMeals.newSlot(),{recipeId:id,cook:cook(date),participants:[],note:'',period:''},before);
 },r.freeMeal?'Repas ajouté au planning':duplicate?'Plat ajouté · Attention : déjà prévu ce mois-ci':'Plat ajouté · courses mises à jour');
}
function moveDay(from,to){
 if(from===to||!data.plans[from])return;
 const a=data.plans[from],b=data.plans[to];
 planningChange(()=>{
  for(const slot of new Set([...Object.keys(a),...Object.keys(b||{})])){
   const first=from+'|'+slot,second=to+'|'+slot,old=data.feedback[first],other=data.feedback[second];
   delete data.feedback[first];delete data.feedback[second];
   if(old&&a[slot]?.recipeId)data.feedback[second]=old;
   if(other&&b?.[slot]?.recipeId)data.feedback[first]=other;
  }
  data.plans[to]=a;
  if(b)data.plans[from]=b;else delete data.plans[from];
 },b?'Journées interverties':'Journée déplacée');
}
function moveDayDialog(from,to=from){modal('<h2>Déplacer la journée</h2><form id="moveDayForm"><label class="field">Date<input id="moveDayDate" type="date" required value="'+to+'"></label><p class="muted">Toutes les recettes suivent. Si la journée est occupée, les journées seront interverties.</p><button class="primary">Déplacer</button></form>');$('#moveDayForm').onsubmit=e=>{e.preventDefault();let date=$('#moveDayDate').value;$('#dialog').close();moveDay(from,date)}}
function openPlanningAdd(button){
 const date=button.dataset.planningAdd,meals=planningEntries(date);
 const actions=[...planningMeals.periods,'Autre'].map(label=>({label,run:()=>{
  editMeal(date,planningMeals.newSlot());
  const field=$('#rsMealSlot');
  if(field)field.value=label==='Autre'?'':label;
 }}));
 if(button.closest('#calendar')&&meals.length>2)actions.push({label:'Voir les '+meals.length+' recettes du jour',run:()=>openPlanningDay(date)});
 showActions(button,actions);
}
function openPlanningDay(date){
 week=monday(new Date(date+'T12:00:00'));
 tab='Cette semaine';
 phonePlanningMonth=false;
 render();
 const row=document.querySelector('[data-week-drop="'+date+'"]');
 row?.querySelector('.week-add-evening')?.focus({preventScroll:true});
 row?.scrollIntoView({block:'nearest'});
}
function bindMealMoves(){
 document.querySelectorAll('[data-planning-day]').forEach(button=>button.onclick=()=>openPlanningDay(button.dataset.planningDay));
 document.querySelectorAll('[data-move]').forEach(el=>el.ondragstart=e=>{e.stopPropagation();e.dataTransfer.setData('text/plain','meal:'+el.dataset.move)});
 document.querySelectorAll('[data-move-day]').forEach(el=>el.ondragstart=e=>{e.stopPropagation();e.dataTransfer.setData('text/plain','day:'+el.dataset.moveDay)});
 document.querySelectorAll('[data-planning-add]').forEach(b=>{
  b.setAttribute('aria-haspopup','menu');
  b.onclick=()=>openPlanningAdd(b);
 });
 document.querySelectorAll('[data-drop],[data-week-drop]').forEach(el=>{
  el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='move'};
  el.ondrop=e=>{
   e.preventDefault();e.stopPropagation();
   const payload=e.dataTransfer.getData('text/plain'),date=el.dataset.drop||el.dataset.weekDrop;
   if(payload.startsWith('day:')){
    const from=payload.slice(4);
    if(planningEntries(date).length)moveDayDialog(from,date);else moveDay(from,date);
    return;
   }
   const target=e.target.closest('[data-target]');
   const slot=target?.dataset.target.split('|')[1];
   if(payload==='meal:'+date+'|'+slot)return;
   let before=slot;
   if(target){
    const bounds=target.getBoundingClientRect();
    if(e.clientY>=bounds.top+bounds.height/2){
     const entries=planningEntries(date);
     const index=entries.findIndex(([id])=>id===slot);
     before=index<0?undefined:entries[index+1]?.[0];
    }
   }
   placePayload(payload,date,before);
  };
 });
}
function ingredientKey(text){return text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ')}
function shoppingItems(){if(window.BazarShoppingNeeds)return window.BazarShoppingNeeds.collect(data,datekey(week),datekey(add(week,6)),{...window.BazarStockTools,key:ingredientKey});let items=new Map();let start=datekey(week),end=datekey(add(week,6));for(const [date,slots] of Object.entries(data.plans)){if(date<start||date>end)continue;for(const [slot,m] of Object.entries(slots)){let r=recipe(m.recipeId);if(!r)continue;for(const text of r.ingredients){let key=ingredientKey(text);if(window.BazarStockTools?window.BazarStockTools.availability(data,text).sufficient:data.stock?.[key])continue;if(!items.has(key))items.set(key,{key,text,uses:[]});items.get(key).uses.push({date,slot,name:r.name})}}}for(const item of data.manualShopping||[]){if(window.BazarStockTools?window.BazarStockTools.availability(data,item.text).sufficient:data.stock?.[item.key])continue;if(!items.has(item.key))items.set(item.key,{...item,uses:[],manual:true})}return [...items.values()].filter(i=>!data.shoppingHidden?.[datekey(week)]?.includes(i.key)).sort((a,b)=>orderPosition(data.shoppingOrder,a.key)-orderPosition(data.shoppingOrder,b.key))}
const productFamilies=['Viande','Surgelés','Fruits et légumes','Épicerie','Produits frais','Autres'];
function familyOf(item){if(data.productFamilies?.[item.key])return data.productFamilies[item.key];let t=ingredientKey(item.text);if(/surgele|congele/.test(t))return 'Surgelés';if(/viande|chair a saucisse|saucisse|jambon|poulet|boeuf|porc|veau|dinde|agneau/.test(t))return 'Viande';return 'Autres'}
function storeOf(item){return data.shops?.[item.key]||data.shopRules?.[familyOf(item)]||({'Viande':'Lidl','Surgelés':'Intermarché'}[familyOf(item)])||'Autres'}
const shoppingStores=['Lidl','Intermarché','Autres'];
function storeCategories(store){return [...new Set([...productFamilies,...(data.shoppingCategories?.[store]||[]),'Sans catégorie'])].filter(c=>!(data.hiddenShoppingCategories?.[store]||[]).includes(c)).sort((a,b)=>orderPosition(data.shoppingCategoryOrder?.[store],a)-orderPosition(data.shoppingCategoryOrder?.[store],b))}
function addShoppingCategory(store,name){name=String(name).trim().slice(0,60);if(!shoppingStores.includes(store)||!name)return false;data.shoppingCategories??={};data.shoppingCategories[store]??=[];if(storeCategories(store).some(c=>c.toLocaleLowerCase('fr')===name.toLocaleLowerCase('fr')))return false;data.hiddenShoppingCategories??={};data.hiddenShoppingCategories[store]=(data.hiddenShoppingCategories[store]||[]).filter(c=>c!==name);data.shoppingCategories[store].push(name);save();return true}
function addShoppingIngredient(store,text,family){text=String(text).trim().slice(0,200);if(!shoppingStores.includes(store)||!text)return false;let key=ingredientKey(text);data.manualShopping??=[];if(!data.manualShopping.some(i=>i.key===key))data.manualShopping.push({key,text});data.shops??={};data.shops[key]=store;data.productFamilies??={};data.productFamilies[key]=storeCategories(store).includes(family)?family:'Autres';data.stock??={};data.stock[key]=false;save();return true}
function shoppingIngredientDialog(store){modal('<h2>Ajouter un ingrédient · '+esc(store)+'</h2><form id="shoppingIngredientForm"><label class="field">Ingrédient et quantité<input id="shoppingIngredientText" required maxlength="200" placeholder="Ex. 500 g de viande hachée"></label><label class="field">Catégorie<select id="shoppingIngredientFamily">'+storeCategories(store).map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></label><button class="primary">Ajouter</button></form>');$('#shoppingIngredientForm').onsubmit=e=>{e.preventDefault();if(!addShoppingIngredient(store,$('#shoppingIngredientText').value,$('#shoppingIngredientFamily').value))return;$('#dialog').close();shopping()}}
function shoppingCategoryDialog(store){modal('<h2>Ajouter une catégorie · '+esc(store)+'</h2><form id="shoppingCategoryForm"><label class="field">Nom<input id="shoppingCategoryName" required maxlength="60"></label><button class="primary">Ajouter</button></form>');$('#shoppingCategoryForm').onsubmit=e=>{e.preventDefault();if(!addShoppingCategory(store,$('#shoppingCategoryName').value))return toast('Choisis un nom de catégorie nouveau.');$('#dialog').close();shopping()}}
function shopping(){let items=shoppingItems();const stores=shoppingStores;$('#main').innerHTML='<section class="panel"><div class="toolbar"><h2>Courses</h2><span>'+fmt(week,{day:'numeric',month:'short'})+' — '+fmt(add(week,6),{day:'numeric',month:'short'})+'</span></div><details class="meal-options"><summary>Répartition par magasin · Viande, surgelés…</summary><div class="store-rules">'+productFamilies.map(family=>'<label>'+esc(family)+'<select data-rule="'+esc(family)+'">'+stores.map(store=>'<option '+((data.shopRules?.[family]||({'Viande':'Lidl','Surgelés':'Intermarché'}[family])||'Autres')===store?'selected':'')+'>'+esc(store)+'</option>').join('')+'</select></label>').join('')+'</div></details><div class="shop-columns">'+stores.map(store=>{let selected=items.filter(item=>storeOf(item)===store),groups=shoppingGroupNames(store,selected);return '<section class="shop-store"><h3>'+esc(store)+'</h3><div class="shop-additions"><button data-add-ingredient="'+esc(store)+'">＋ Ingrédient</button><button data-add-shopping-category="'+esc(store)+'">＋ Catégorie</button></div>'+groups.map(family=>'<section class="shopping-group"><h4>'+esc(family)+'</h4>'+selected.filter(item=>familyOf(item)===family).map(item=>'<article class="shop-item"><strong>'+esc(item.text)+(item.uses.length>1?' × '+item.uses.length:'')+'</strong><label>Catégorie <select data-family="'+esc(item.key)+'" aria-label="Catégorie de '+esc(item.text)+'">'+storeCategories(store).map(f=>'<option '+(f===familyOf(item)?'selected':'')+'>'+esc(f)+'</option>').join('')+'</select></label><select data-shop="'+esc(item.key)+'" aria-label="Magasin pour '+esc(item.text)+'"><option value="">Selon le type</option>'+stores.map(n=>'<option '+(data.shops?.[item.key]===n?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select><button data-bought="'+esc(item.key)+'" class="tiny">Mettre en stock</button>'+(item.manual?'<button data-remove-shopping="'+esc(item.key)+'" class="tiny">Retirer</button>':'')+'<small>'+item.uses.map(u=>esc(u.name)+' · '+esc([fmt(new Date(u.date+'T12:00:00'),{day:'numeric',month:'short'}),planningMeals.label(u.slot,data.plans?.[u.date]?.[u.slot])].filter(Boolean).join(' '))).join('<br>')+'</small></article>').join('')+'</section>').join('')+(!selected.length?'<p class="muted">Aucun ingrédient à acheter.</p>':'')+'</section>'}).join('')+'</div></section>';document.querySelectorAll('[data-add-ingredient]').forEach(b=>b.onclick=()=>shoppingIngredientDialog(b.dataset.addIngredient));document.querySelectorAll('[data-add-shopping-category]').forEach(b=>b.onclick=()=>shoppingCategoryDialog(b.dataset.addShoppingCategory));document.querySelectorAll('[data-rule]').forEach(s=>s.onchange=()=>{data.shopRules??={};data.shopRules[s.dataset.rule]=s.value;save();shopping()});document.querySelectorAll('[data-family]').forEach(s=>s.onchange=()=>{data.productFamilies??={};data.productFamilies[s.dataset.family]=s.value;save();shopping()});document.querySelectorAll('[data-shop]').forEach(s=>s.onchange=()=>{data.shops??={};if(s.value)data.shops[s.dataset.shop]=s.value;else delete data.shops[s.dataset.shop];save();shopping()});document.querySelectorAll('[data-bought]').forEach(b=>b.onclick=()=>{data.stock??={};data.stock[b.dataset.bought]=true;save();shopping()});document.querySelectorAll('[data-remove-shopping]').forEach(b=>b.onclick=()=>{data.manualShopping=data.manualShopping.filter(i=>i.key!==b.dataset.removeShopping);save();shopping()})}

function reserves(){renderEditableReserves()}

function feedback(k,s){if(!data.profile)return profiles();let id=k+'|'+s,f=data.feedback[id]??={likes:[],comments:[]},r=recipe(data.plans[k][s].recipeId);modal(`<h2>${esc(r.name)}</h2><p>Ton avis sur ce repas</p><button id="like" class="${f.likes.includes(data.profile)?'liked':''}">♥ ${f.likes.includes(data.profile)?'Retirer mon like':'J’aime ce repas'} · ${f.likes.length}</button><p class="muted">${esc(f.likes.map(displayName).join(', ')||'Pas encore de likes')}</p><h3>Commentaires</h3>${f.comments.map(c=>`<p><strong>${esc(displayName(c.person))}</strong> : ${esc(c.text)}</p>`).join('')||'<p class="muted">Le premier mot est à vous.</p>'}<form id="commentform"><label class="field">Ton commentaire<textarea id="comment" required maxlength="1000"></textarea></label><button class="primary">Publier mon commentaire</button></form><p class="muted">Les cœurs permettent de connaître les goûts de chacun.</p>`);$('#like').onclick=()=>{f.likes=f.likes.includes(data.profile)?f.likes.filter(n=>n!==data.profile):[...f.likes,data.profile];save();render();feedback(k,s)};$('#commentform').onsubmit=e=>{e.preventDefault();let t=$('#comment').value.trim();if(!t)return;f.comments.push({person:data.profile,text:t,date:new Date().toISOString()});save();feedback(k,s)}}
function loadRecipePreview(img){
 const source=img.dataset.recipePreview;
 if(!source)return;
 delete img.dataset.recipePreview;
 const media=window.BazarCloud?.media;
 if(!media){img.src=source;return;}
 media.url(source).catch(()=>source).then(url=>{if(img.isConnected)img.src=url;});
}
const pendingRecipePreviews=new Set();
const recipePreviewObserver=typeof IntersectionObserver==='function'?new IntersectionObserver((entries,observer)=>{
 for(const {target,isIntersecting} of entries)if(isIntersecting||!target.isConnected){
  observer.unobserve(target);
  pendingRecipePreviews.delete(target);
  if(target.isConnected)loadRecipePreview(target);
 }
},{rootMargin:'250px'}):null;
function bindRecipeImages(root){
 for(const img of pendingRecipePreviews)if(!img.isConnected){
  recipePreviewObserver.unobserve(img);
  pendingRecipePreviews.delete(img);
 }
 root.querySelectorAll('img[data-recipe-image]').forEach(img=>{
 img.onerror=()=>{img.onerror=null;img.src=RECIPE_PLACEHOLDER;img.alt=''};
 if(img.dataset.recipePreview){
  if(recipePreviewObserver){pendingRecipePreviews.add(img);recipePreviewObserver.observe(img);}
  else loadRecipePreview(img);
 }else if(img.complete&&img.naturalWidth===0)img.onerror();
 });
}
function cards(list){return list.map(r=>`<article class="card" draggable="true" data-drag="${r.id}"><img loading="lazy" decoding="async" data-recipe-preview="${esc(r.photo)}" alt="" data-recipe-image><button type="button" class="remove-cross card-remove" data-remove-recipe="${r.id}" aria-label="Retirer ${esc(r.name)}" title="Retirer cette recette">×</button><section><h3>${esc(r.name)}</h3><span class="muted">${esc(r.categories.join(' · '))}</span><div class="actions"><button class="tiny" data-open="${r.id}">Voir la recette</button></div></section></article>`).join('')||'<p>Aucune recette pour cette recherche.</p>'}
function bindOpen(el){bindRecipeImages(el);el.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openRecipe(b.dataset.open));el.querySelectorAll('[data-drag]').forEach(c=>c.ondragstart=e=>e.dataTransfer.setData('text/plain',c.dataset.drag))}
function catalogPage(){ $('#main').innerHTML='<section class="panel"><div class="catalog-heading"><h2>Nos recettes</h2><button type="button" class="add-recipe-button" id="addRecipe">＋ Ajouter une recette</button><button id="categories">Gérer les catégories</button></div><div id="catalog"></div></section>';catalog($('#catalog'));$('#addRecipe').onclick=()=>addRecipeDialog();$('#categories').onclick=categories}
let sideNotebook='';
function catalog(el){el.innerHTML=(el.id==='side'?'<label class="side-notebook-label"><select id="sideNotebook" aria-label="Choisir un carnet de famille"><option value="">Toutes les recettes</option>'+notebookEntries().map(n=>'<option value="'+esc(n.id)+'" '+(sideNotebook===n.id?'selected':'')+'>'+n.avatar+' '+esc(n.name)+'</option>').join('')+'</select></label>':'')+'<label>Rechercher une recette<input class="search" id="search" type="search" placeholder="Un plat, une envie…" value="'+esc(query)+'"></label><div class="filters">'+['Toutes',...data.categories].map(c=>`<button class="tiny ${filter===c?'active':''}" data-filter="${esc(c)}">${esc(c)}</button>`).join('')+'<button type="button" class="tiny add-category" id="sideCategories" aria-label="Ajouter ou modifier les catégories">＋ Catégorie</button></div><div class="cards" id="cards"></div>';$('#sideCategories').onclick=categories;function fill(){let notebook=el.id==='side'?notebookEntries().find(n=>n.id===sideNotebook):null;let list=(notebook?recipesForNotebook(notebook):data.recipes).filter(r=>!r.freeMeal).filter(r=>(window.BazarRecipeCategories?.search?window.BazarRecipeCategories.search(r,query):r.name.toLocaleLowerCase('fr').includes(query.toLocaleLowerCase('fr')))&&(window.BazarRecipeCategories?window.BazarRecipeCategories.matches(data,r,filter):(filter==='Toutes'||r.categories.includes(filter))));$('#cards').innerHTML=cards(list);bindOpen($('#cards'))}fill();if(el.id==='side')$('#sideNotebook').onchange=e=>{sideNotebook=e.target.value;catalog(el)};$('#search').oninput=e=>{query=e.target.value;fill()};el.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;catalog(el)})}
function openRecipe(id){let r=recipe(id),saved=r.favorites.includes(data.profile);modal(`<img class="hero" data-recipe-image src="${esc(r.photo)}" alt="" data-recipe-image><h2>${esc(r.name)}</h2><div class="actions"><button id="editRecipe">Modifier la recette</button>${sourceKey(r.source)?`<a class="recipe-origin" href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">Voir la recette d’origine${r.source.includes('jow.fr')?' sur Jow':''}</a>`:''}</div><p>${r.portions} portions · ${esc(r.categories.join(' · '))}</p><button id="notebook">${saved?'Retirer de mon carnet':'Ajouter à mon carnet'}</button><div class="family-book-options">${familyBooks.map(book=>`<label><input type="checkbox" data-recipe-book="${book.id}" ${(r.books||[]).includes(book.id)?'checked':''}> ${esc(book.name)}</label>`).join('')}</div><h3>Ingrédients</h3><ul>${r.ingredients.map(i=>'<li>'+esc(i)+'</li>').join('')}</ul><h3>Préparation</h3>${BazarRecipeWriting.preparation(r.steps)}<p class="notice">${esc(r.notes)}</p><h3>Catégories</h3><div class="filters">${data.categories.map(c=>`<label><input type="checkbox" data-cat="${esc(c)}" ${r.categories.includes(c)?'checked':''}> ${esc(c)}</label>`).join('')}</div><h3>Prévoir ce plat</h3><form id="schedule"><label class="field">Date<input id="scheduleDate" type="date" value="${datekey(today)}" required></label><label class="field">Repas<select id="scheduleSlot"><option value="midi">Midi</option><option value="soir">Soir</option></select></label><button class="primary">Ajouter au planning</button></form>`);bindRecipeImages($('#dialog'));document.querySelectorAll('[data-recipe-book]').forEach(box=>box.onchange=()=>{r.books=(r.books||[]).filter(id=>id!==box.dataset.recipeBook);if(box.checked)r.books.push(box.dataset.recipeBook);save();if(page==='Carnets')notebooks()});$('#editRecipe').onclick=()=>addRecipeDialog(id);$('#notebook').onclick=()=>{if(!data.profile)return profiles();r.favorites=saved?r.favorites.filter(n=>n!==data.profile):[...r.favorites,data.profile];save();openRecipe(id);if(page==='Carnets')render()};document.querySelectorAll('[data-cat]').forEach(c=>c.onchange=()=>{r.categories=c.checked?[...r.categories,c.dataset.cat]:r.categories.filter(x=>x!==c.dataset.cat);save();render()});$('#schedule').onsubmit=e=>{e.preventDefault();editMeal($('#scheduleDate').value,$('#scheduleSlot').value,id)}}
function categories(){modal('<h2>Les catégories de la famille</h2><p>Renommer ou supprimer une catégorie ne supprime aucune recette.</p>'+data.categories.map((c,i)=>`<div class="categoryrow"><input aria-label="Nom de la catégorie" data-category="${i}" value="${esc(c)}"><button data-rename="${i}">Renommer</button><button data-delete="${i}" aria-label="Supprimer ${esc(c)}">✕</button></div>`).join('')+'<form id="addcategory" class="categoryrow"><input id="newcategory" placeholder="Nouvelle catégorie" required maxlength="50"><button class="primary">Ajouter</button></form>');document.querySelectorAll('[data-rename]').forEach(b=>b.onclick=()=>{let i=+b.dataset.rename,old=data.categories[i],n=document.querySelector(`[data-category="${i}"]`).value.trim();if(!n||data.categories.some((c,j)=>j!==i&&c.toLowerCase()===n.toLowerCase()))return toast('Choisis un nom unique.');data.categories[i]=n;data.recipes.forEach(r=>r.categories=r.categories.map(c=>c===old?n:c));filter='Toutes';save();render();categories()});document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{let old=data.categories[+b.dataset.delete];data.categories=data.categories.filter(c=>c!==old);data.recipes.forEach(r=>r.categories=r.categories.filter(c=>c!==old));filter='Toutes';save();render();categories()});$('#addcategory').onsubmit=e=>{e.preventDefault();let n=$('#newcategory').value.trim();if(!n||data.categories.some(c=>c.toLowerCase()===n.toLowerCase()))return toast('Cette catégorie existe déjà ou son nom est vide.');data.categories.push(n);save();render();categories()}}
let openedNotebook=null;
const familyBooks=[{id:'book-maman',name:'Le livre de recettes de Maman',avatar:avatar('GG'),book:true},{id:'book-mamy',name:'Le livre de recettes de Mamy',avatar:'👵🏻',book:true}];
function notebookEntries(){return [...people.map(([id,a])=>({id,name:'Le carnet de '+displayName(id),avatar:a,book:false})),...familyBooks]}
function recipesForNotebook(entry){return data.recipes.filter(r=>entry.book?(r.books||[]).includes(entry.id):r.favorites.includes(entry.id))}
function notebooks(){let entries=notebookEntries(),selected=entries.find(n=>n.id===openedNotebook);$('#main').innerHTML='<div class="intro"><h2>Les carnets de famille</h2></div>'+(selected?'<section class="panel open-notebook"><button id="closeNotebook">‹ Tous les carnets</button><div class="catalog-heading"><h2>'+selected.avatar+' '+esc(selected.name)+'</h2><button id="addNotebookRecipe" class="add-recipe-button">＋ Ajouter une recette</button></div><div class="cards">'+(recipesForNotebook(selected).length?cards(recipesForNotebook(selected)):'<p>Aucune recette pour le moment.</p>')+'</div></section>':'<div class="notebook-covers">'+entries.map(n=>'<button class="notebook-cover" data-notebook="'+esc(n.id)+'"><span class="cover-avatar" aria-hidden="true">'+n.avatar+'</span><strong>'+esc(n.name)+'</strong><small>'+recipesForNotebook(n).length+' recette(s)</small></button>').join('')+'</div>');document.querySelectorAll('[data-notebook]').forEach(button=>button.onclick=()=>{openedNotebook=button.dataset.notebook;notebooks()});if(selected){$('#closeNotebook').onclick=()=>{openedNotebook=null;notebooks()};$('#addNotebookRecipe').onclick=()=>addRecipeDialog(null,selected.id)};bindOpen($('#main'))}

function placeholder(){let courses=page==='Courses';$('#main').innerHTML=`<section class="panel placeholder"><div class="symbol">${courses?'🧺':'🫙'}</div><span class="eyebrow">ON PRÉPARE LA SUITE</span><h2>${page}</h2><p>${courses?'Ici, les ingrédients des repas pourront être réunis pour préparer les courses de la famille.':'Ici, vous pourrez retrouver ce qui reste dans les placards, le réfrigérateur et le congélateur.'}</p><div class="notice">Cette rubrique sera développée dans une prochaine étape, après validation du planning et des recettes.</div><div class="actions"><button id="backhome" class="primary">Revenir à table</button></div></section>`;$('#backhome').onclick=()=>{page='À table !';render()}}
$('#settings').onclick=()=>{modal('<h2>Paramètres</h2><h3>Stockage actuel</h3><p id="familyStorageStatus" class="muted">Les données sont enregistrées uniquement sur cet appareil, dans ce navigateur.</p><div class="actions"><button id="settingsExport">Sauvegarder mes données</button><button id="settingsImport">Restaurer une sauvegarde</button></div>');$('#settingsExport').onclick=()=>$('#export').click();$('#settingsImport').onclick=()=>$('#import').click()};$('#profile').onchange=e=>{data.profile=e.target.value||null;save();render()};$('#export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='bazar-organise-'+datekey(today)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('#import').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{let incoming=JSON.parse(await f.text());if(incoming.version!==1||!Array.isArray(incoming.recipes)||!incoming.plans||!Array.isArray(incoming.categories)||!incoming.feedback||!incoming.recipes.every(r=>typeof r.id==='string'&&typeof r.name==='string'&&Array.isArray(r.categories)&&Array.isArray(r.ingredients)&&Array.isArray(r.steps)&&Array.isArray(r.favorites)))throw Error();modal('<h2>Restaurer cette sauvegarde ?</h2><p>Elle remplacera les données actuellement enregistrées dans ce navigateur. Pense à les sauvegarder d’abord.</p><button id="confirmImport" class="primary">Remplacer avec la sauvegarde</button>');$('#confirmImport').onclick=()=>{data=incoming;installJowRecipe();save();$('#dialog').close();render();toast('Sauvegarde restaurée')}}catch{toast('Ce fichier n’est pas une sauvegarde compatible.')}e.target.value=''};
function toolId(){return 'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8)}
function readMealPayload(payload){if(payload.startsWith('meal:')){let [date,slot]=payload.slice(5).split('|'),meal=data.plans[date]?.[slot];return meal?.recipeId?{id:toolId(),date,slot,meal,feedback:data.feedback[date+'|'+slot]}:null}if(payload.startsWith('park:'))return data.parking?.find(p=>p.id===payload.slice(5))||null;return null}
function takeMealPayload(payload){let entry=readMealPayload(payload);if(!entry)return null;if(payload.startsWith('meal:')){delete data.plans[entry.date][entry.slot];delete data.feedback[entry.date+'|'+entry.slot]}else data.parking=data.parking.filter(p=>p.id!==entry.id);return entry}
function parkPayload(payload){if(!readMealPayload(payload))return false;return planningChange(()=>{const entry=takeMealPayload(payload);data.parking??=[];data.parking.push(entry);},'Repas ajouté aux idées',['plans','feedback','parking']);}
function trashPayload(payload){if(!readMealPayload(payload))return false;return planningChange(()=>{const entry=takeMealPayload(payload);data.trash??=[];data.trash.push(entry);},'Retiré du planning · Annuler disponible dans la corbeille',['plans','feedback','parking','trash']);}

function reinsertMeal(entry,date,before,requestedPeriod){
 const day=data.plans[date]??={};
 const slot=entry.slot&&!day[entry.slot]?.recipeId?entry.slot:planningMeals.newSlot();
 const period=requestedPeriod??planningMeals.label(entry.slot,entry.meal);
 planningMeals.insert(day,slot,{...entry.meal,period},before);
 if(entry.feedback)data.feedback[date+'|'+slot]=entry.feedback;else delete data.feedback[date+'|'+slot];
}
function restoreTrash(index){
 const i=Number.isInteger(index)?index:(data.trash?.length||0)-1;
 if(!data.trash||i<0||i>=data.trash.length)return;
 const entry=data.trash[i];
 const order=planningMeals.entries({...data.plans[entry.date],[entry.slot]:entry.meal});
 const next=order[order.findIndex(([slot])=>slot===entry.slot)+1]?.[0];
 planningChange(()=>{data.trash.splice(i,1);reinsertMeal(entry,entry.date,next);},'Repas restauré',['plans','feedback','trash']);
}
function placePayload(payload,date,before,period){
 if(payload.startsWith('meal:')){
  const [from,slot]=payload.slice(5).split('|');
  return moveMeal(from,slot,date,before);
 }
 if(payload.startsWith('park:')){
  const entry=readMealPayload(payload);
  if(!entry)return false;
  return planningChange(()=>{
   takeMealPayload(payload);
   reinsertMeal(entry,date,before,period??ideaMealLabel(entry));
  },'Repas replacé',['plans','feedback','parking']);
 }
 if(recipe(payload))return scheduleRecipe(date,payload,before);
 return false;
}
function planningPeriodInput(id,value){
 const labels=planningMeals.periods;
 const suggestions='planning-label-'+id;
 return '<label class="field">Libellé (facultatif)<input id="'+id+'" maxlength="60" list="'+suggestions+'" value="'+esc(value||'')+'"></label><datalist id="'+suggestions+'">'+labels.map(label=>'<option value="'+esc(label)+'">').join('')+'</datalist>';
}
function parkingDestination(id){
 const entry=data.parking?.find(p=>p.id===id);
 if(!entry)return;
 modal('<h2>Replacer '+esc(recipe(entry.meal.recipeId)?.name)+'</h2><form id="parkingForm"><label class="field">Date<input id="parkingDate" type="date" required value="'+entry.date+'"></label>'+planningPeriodInput('parkingSlot',ideaMealLabel(entry))+'<button class="primary">Replacer</button><button type="button" id="parkingTrash">Corbeille</button></form>');
 $('#parkingForm').onsubmit=e=>{e.preventDefault();const date=$('#parkingDate').value;if(date&&placePayload('park:'+id,date,undefined,$('#parkingSlot').value.trim()))$('#dialog').close();};
 $('#parkingTrash').onclick=()=>{$('#dialog').close();trashPayload('park:'+id)};
}
function plannerTools(){let el=$('#plannerTools');if(!el)return;el.classList.toggle('parking-empty',!(data.parking?.length));el.innerHTML='<section id="parkingZone" class="parking-zone" aria-label="'+(phoneAppearanceLocked?'Menus en attente':'Zone temporaire pour déplacer les repas')+'"><strong>'+(phoneAppearanceLocked?'Menus en attente':'Des idées')+'</strong>'+(phoneAppearanceLocked&&!data.parking?.length?'<small class="phone-parking-empty">Aucun menu en attente</small>':'')+'<div class="parking-cards">'+(data.parking||[]).map(p=>{let r=recipe(p.meal.recipeId);return '<button class="parking-card" draggable="true" data-park="'+p.id+'"><img src="'+esc(r?.photo)+'" alt=""><span>'+esc(r?.name)+'</span><small>'+avatar(p.meal.cook)+' '+esc(displayName(p.meal.cook))+'</small></button>'}).join('')+'</div></section><section id="trashZone" class="trash-zone" aria-label="Déposer un repas ici pour le retirer du planning"><button id="toggleTrash" type="button" aria-expanded="'+trashExpanded+'" aria-controls="trashContents">Corbeille</button>'+trashContents()+'</section>';$('#toggleTrash').onclick=()=>{trashExpanded=!trashExpanded;plannerTools()};if($('#closeTrash'))$('#closeTrash').onclick=()=>{trashExpanded=false;plannerTools()};document.querySelectorAll('[data-trash-index]').forEach(b=>b.onclick=()=>restoreTrash(Number(b.dataset.trashIndex)));if($('#undoTrash'))$('#undoTrash').onclick=()=>restoreTrash();document.querySelectorAll('[data-park]').forEach(b=>{b.onclick=()=>parkingDestination(b.dataset.park);b.ondragstart=e=>{e.stopPropagation();e.dataTransfer.setData('text/plain','park:'+b.dataset.park)}});for(let [id,fn] of [['#parkingZone',parkPayload],['#trashZone',trashPayload]]){let zone=$(id);zone.ondragover=e=>{e.preventDefault();zone.classList.add('drop-active')};zone.ondragleave=()=>zone.classList.remove('drop-active');zone.ondrop=e=>{e.preventDefault();e.stopPropagation();fn(e.dataTransfer.getData('text/plain'))}}}

let trashExpanded=false;
function trashContents(){if(!trashExpanded)return '';return '<section id="trashContents" class="trash-contents" aria-label="Repas retirés"><div class="trash-heading"><strong>Repas retirés</strong><details class="trash-menu"><summary aria-label="Actions de la corbeille">⋯</summary><div><button type="button" id="emptyTrash" '+(!(data.trash?.length)?'disabled':'')+'>Vider la corbeille</button></div></details><button id="closeTrash" aria-label="Fermer la corbeille">×</button></div><div class="trash-items">'+(data.trash?.length?data.trash.map((entry,index)=>{const r=recipe(entry.meal.recipeId);return '<article class="trash-item"><img src="'+esc(r?.photo||'')+'" alt=""><div><strong>'+esc(r?.name||'Repas')+'</strong><small>'+fmt(new Date(entry.date+'T12:00:00'),{day:'numeric',month:'short',year:'numeric'})+' · '+(esc(planningMeals.label(entry.slot,entry.meal))||'Sans libellé')+'</small></div><button data-trash-index="'+index+'">Récupérer</button></article>'}).reverse().join(''):'<p>La corbeille est vide.</p>')+'</div></section>'}

installJowRecipe();renderAfterBoot();
