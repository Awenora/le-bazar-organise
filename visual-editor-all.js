/* Extension de la même session et des mêmes sauvegardes à toutes les rubriques. */
const visualSiteRegistry=[
 {key:'ui:header',selector:'body>header',label:'Barre supérieure',min:400,max:2000},
 {key:'ui:navigation',selector:'#globalNav',label:'Intercalaires de navigation',min:200,max:1200},
 {key:'ui:month',selector:'.month-panel',label:'Calendrier mensuel',min:300,max:1600},
 {key:'ui:calendar',selector:'#calendar',label:'Grille du calendrier',min:300,max:1600},
 {key:'ui:week',selector:'.side-panel',label:'Panneau de droite',min:250,max:900},
 {key:'ui:weeklist',selector:'.week-list',label:'Semainier',min:220,max:900},
 {key:'ui:ideas',selector:'#parkingZone',label:'Zone des idées',min:100,max:1600},
 {key:'ui:trash',selector:'#trashZone',label:'Corbeille',min:90,max:500},
 {key:'ui:recipebar',selector:'.recipe-toolstrip',label:'Commandes Recettes',min:300,max:1400},
 {key:'ui:recipecards',selector:'.cards',label:'Collection de recettes',min:250,max:1800},
 {key:'ui:shoppingweek',selector:'.courses-arrow-nav',label:'Semaine des courses',min:180,max:1000},
 {key:'ui:shoppingfilter',selector:'.courses-display-controls',label:'Choix du magasin',min:180,max:1000},
 {key:'ui:stockbar',selector:'.stock-toolbar',label:'Commandes Stock',min:250,max:1400},
 {key:'ui:notebookbar',selector:'.intro',label:'Commandes Carnets',min:250,max:1600},
 {key:'ui:openbook',selector:'.open-notebook',label:'Carnet ouvert',min:300,max:1800}
];
function generalVisualKey(key){return typeof key==='string'&&(visualSiteRegistry.some(r=>r.key===key)||/^ui:(recipe|store|rayon|notebook|button|toolbar|weekmeal|item):/.test(key))}
function generalVisualSelector(key){return '[data-site-visual-key='+JSON.stringify(key)+']'}
function siteVisualCandidates(){const candidates=[];function add(el,key,label,min=100,max=1600){if(!el)return;el.dataset.siteVisualKey=key;candidates.push({el,key,label,min,max})}
 for(const r of visualSiteRegistry)document.querySelectorAll(r.selector).forEach(el=>add(el,r.key,r.label,r.min,r.max));
 document.querySelectorAll('.card[data-drag]').forEach(el=>add(el,'ui:recipe:'+encodeURIComponent(el.dataset.drag),'Fiche · '+(el.querySelector('h3')?.textContent.replace(/Voir.*$/,'').trim()||'Recette'),140,650));
 document.querySelectorAll('.shop-store[data-organize-store]').forEach(el=>add(el,'ui:store:'+encodeURIComponent(el.dataset.organizeStore),'Magasin · '+el.dataset.organizeStore,230,900));
 document.querySelectorAll('.shopping-group[data-organize-id]').forEach(el=>add(el,'ui:rayon:'+encodeURIComponent(el.dataset.organizeStore+'|'+el.dataset.organizeId),'Rayon · '+el.dataset.organizeId,140,900));
 document.querySelectorAll('.notebook-removable').forEach(el=>{const id=el.querySelector('[data-notebook]')?.dataset.notebook;if(id)add(el,'ui:notebook:'+encodeURIComponent(id),'Carnet · '+el.querySelector('[data-notebook]').textContent.trim(),180,600)});
 document.querySelectorAll('#main .toolbar').forEach((el,i)=>add(el,'ui:toolbar:'+encodeURIComponent(page)+':'+i,'Barre de commandes · '+page,200,1600));
 document.querySelectorAll('#globalNav button,#main button[id],#main .recipe-toolstrip>button,body>header>#settings').forEach(el=>{const id=el.id||el.dataset.page||el.textContent.trim();if(id)add(el,'ui:button:'+encodeURIComponent(el.closest('header')?'header':page)+':'+encodeURIComponent(id),'Bouton · '+(el.getAttribute('aria-label')||el.textContent.trim()),30,600)});
 document.querySelectorAll('.weekmeal[data-move]').forEach(el=>add(el,'ui:weekmeal:'+encodeURIComponent(el.dataset.move),'Repas · '+(el.querySelector('strong')?.textContent||el.dataset.move),120,900));
 document.querySelectorAll('.shop-item[data-organize-id]').forEach(el=>add(el,'ui:item:'+encodeURIComponent(el.dataset.organizeId),'Ingrédient · '+(el.querySelector('strong')?.textContent.replace(/Stock$/,'').trim()||''),120,900));
 return candidates;
}
function allVisualCandidates(){const result=siteVisualCandidates();document.querySelectorAll(visualPilotRegistry.search.selector).forEach(el=>result.push({key:'search',el,label:'Recherche Recettes',min:140,max:600}));document.querySelectorAll(visualPilotRegistry.stock.selector).forEach(el=>result.push({key:'stock:'+el.dataset.freeCategory,el,label:'Stock · '+el.querySelector('h3').textContent,min:230,max:800}));return result}
const cleanBeforeAllVisual=cleanVisualPreferences;
cleanVisualPreferences=function(value){const result=cleanBeforeAllVisual(value);for(const [key,v] of Object.entries(value?.elements||{})){if(!generalVisualKey(key)||!v||typeof v!=='object')continue;const p={};for(const [name,min,max] of [['width',30,2000],['height',24,1400],['alpha',0,100],['spacing',0,40],['fontSize',9,36],['radius',0,40]])if(typeof v[name]==='number'&&Number.isFinite(v[name]))p[name]=Math.max(min,Math.min(max,v[name]));for(const name of ['background','color'])if(/^#[0-9a-f]{6}$/i.test(v[name]||''))p[name]=v[name];if(key==='ui:calendar'&&(v.mealOverflow===0||v.mealOverflow===1))p.mealOverflow=v.mealOverflow;if(Object.keys(p).length)result.elements[key]=p}return result};
const selectorBeforeAllVisual=visualSelector;
visualSelector=function(key){return generalVisualKey(key)?generalVisualSelector(key):selectorBeforeAllVisual(key)};
const stylesBeforeAllVisual=visualStyleText;
visualStyleText=function(preferences){const clean=cleanVisualPreferences(preferences),pilot={version:1,elements:{}};for(const [key,p] of Object.entries(clean.elements))if(!generalVisualKey(key))pilot.elements[key]=p;let css=stylesBeforeAllVisual(pilot);for(const [key,p] of Object.entries(clean.elements)){if(!generalVisualKey(key))continue;const selector=':is(#main,body>header)'+generalVisualSelector(key)+',:is(#main,body>header) '+generalVisualSelector(key);let declarations='';if(p.width!==undefined)declarations+='width:'+p.width+'px!important;max-width:100%;';if(p.height!==undefined)declarations+='height:'+p.height+'px!important;';if(p.alpha!==undefined||p.background){const hex=p.background||'#fff3df',rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));declarations+='background:rgba('+rgb.join(',')+','+(p.alpha??73)/100+')!important;'}if(p.spacing!==undefined)declarations+='padding:'+p.spacing+'px!important;gap:'+p.spacing+'px!important;';if(p.fontSize!==undefined)declarations+='font-size:'+p.fontSize+'px!important;';if(p.radius!==undefined)declarations+='border-radius:'+p.radius+'px!important;';if(p.color)declarations+='color:'+p.color+'!important;';css+=selector+'{'+declarations+'}';if(p.fontSize!==undefined||p.color){const descendant=generalVisualSelector(key)+' :is(h2,h3,h4,p,strong,small,label,button,input,select,textarea)';css+=descendant+'{'+(p.fontSize!==undefined?'font-size:'+p.fontSize+'px!important;':'')+(p.color?'color:'+p.color+'!important;':'')+'}'}if(key==='ui:calendar'&&p.mealOverflow===0)css+=generalVisualSelector(key)+' .day-more{display:none!important}';if(key.startsWith('ui:notebook:')&&(p.alpha!==undefined||p.background))css+=generalVisualSelector(key)+' .notebook-cover{background:rgba('+[1,3,5].map(i=>parseInt((p.background||'#fff3df').slice(i,i+2),16)).join(',')+','+(p.alpha??73)/100+')!important}'}return css};
const applyBeforeAllVisual=applyVisualPreferences;
applyVisualPreferences=function(){siteVisualCandidates();applyBeforeAllVisual()};
function siteVisualDefaults(key){const el=visualTarget(key);if(!el)return {};const s=getComputedStyle(el),color=s.color.match(/\d+/g)||[56,39,25],hex='#'+color.slice(0,3).map(v=>Number(v).toString(16).padStart(2,'0')).join('');return {width:el.offsetWidth,height:el.offsetHeight,alpha:73,spacing:parseInt(s.paddingTop)||0,fontSize:Math.round(parseFloat(s.fontSize)||14),radius:parseInt(s.borderTopLeftRadius)||0,...(key==='ui:calendar'?{mealOverflow:1}:{}),background:'#fff3df',color:hex}}
const valuesBeforeAllVisual=visualValues;
visualValues=function(key){return generalVisualKey(key)?{...siteVisualDefaults(key),...(visualEditSession?.draft.elements[key]||{})}:valuesBeforeAllVisual(key)};
updateVisualProperty=function(name,value){if(!visualEditSession?.key||!['width','height','alpha','spacing','fontSize','radius','background','color','mealOverflow'].includes(name))return;const key=visualEditSession.key;visualEditSession.draft.elements[key]??={};visualEditSession.draft.elements[key][name]=['background','color'].includes(name)?value:Number(value);visualEditSession.draft=cleanVisualPreferences(visualEditSession.draft);applyVisualPreferences()};
startVisualEditor=function(seasonalMonth){
 seasonalMonth=Number.isInteger(seasonalMonth)?seasonalMonth:null;
 if(visualEditSession||(phoneAppearanceLocked&&!seasonalMonth))return;
 $('#dialog').close();
 const baseline=cleanVisualPreferences(data.visualPreferences);
 includeSharedMonthFonts(baseline);
 visualEditSession={baseline,draft:structuredClone(baseline),key:null,seasonalMonth};
 if(seasonalMonth){
  visualEditSession.seasonalMode=juneDecorationMode();
  visualEditSession.key=seasonalDecorationKey();
  document.body.classList.add('seasonal-sizing');
  $('#main').inert=true;
  document.querySelector('body>header').inert=true;
 }else document.body.classList.add('visual-editing');
 applyVisualPreferences();renderVisualEditor();
 if(seasonalMonth){const title=$('#visualEditorPanel h2');title.tabIndex=-1;title.focus({preventScroll:true});}
};
renderVisualEditor=function(){if(!visualEditSession)return;let panel=document.querySelector('#visualEditorPanel');if(!panel){panel=document.createElement('aside');panel.id='visualEditorPanel';panel.setAttribute('aria-label','Personnaliser le site');document.body.appendChild(panel)}const candidates=allVisualCandidates(),key=visualEditSession.key,current=candidates.find(c=>c.key===key),general=generalVisualKey(key),values=current?visualValues(key):{};panel.innerHTML='<h2>Personnaliser le site</h2><p>Choisis une rubrique, puis clique sur un élément ou sélectionne-le dans la liste.</p><div class="visual-page-choices">'+['À table !','Recettes','Courses','Réserves','Carnets'].map(n=>'<button type="button" data-visual-page="'+esc(n)+'" aria-pressed="'+(page===n)+'">'+esc(n==='Réserves'?'Stock':n)+'</button>').join('')+'</div><label class="visual-field">Élément à personnaliser<select id="visualElementChoice"><option value="">Choisir…</option>'+[...new Map(candidates.map(c=>[c.key,c])).values()].map(c=>'<option value="'+esc(c.key)+'" '+(key===c.key?'selected':'')+'>'+esc(c.label)+'</option>').join('')+'</select></label>'+(current?'<h3>'+esc(current.label)+'</h3>'+Object.entries(values).map(([name,value])=>{if(name==='mealOverflow')return '<label class="visual-field"><input type="checkbox" data-visual-property="mealOverflow" '+(value?'checked':'')+'> Afficher le nombre de recettes supplémentaires</label>';const labels={width:'Largeur',height:'Hauteur',alpha:'Opacité du fond',spacing:key==='search'?'Espace avec les boutons':'Espacement intérieur',fontSize:'Taille du texte',radius:'Arrondi des bords',background:'Couleur du fond',color:'Couleur du texte'},isColor=['background','color'].includes(name),min=name==='width'?current.min:name==='height'?24:name==='fontSize'?9:0,max=name==='width'?current.max:name==='height'?1400:name==='alpha'?100:name==='fontSize'?36:40;return '<label class="visual-field">'+labels[name]+(isColor?'':' <output id="visualOutput-'+name+'">'+value+(name==='alpha'?' %':' px')+'</output>')+'<input type="'+(isColor?'color':'range')+'" data-visual-property="'+name+'" aria-label="'+labels[name]+'" '+(isColor?'':'min="'+min+'" max="'+max+'"')+' value="'+value+'"></label>'}).join('')+'<button type="button" id="visualReset">Restaurer les réglages d’origine de l’élément</button>':'<p>Les éléments disponibles dépendent de la rubrique ouverte.</p>')+'<div class="visual-editor-actions"><button type="button" id="visualSave">Enregistrer</button><button type="button" id="visualCancel">Annuler les modifications</button><button type="button" id="visualExit">Quitter sans enregistrer</button></div><small>Seuls les réglages que tu modifies sont appliqués. Les recettes, repas, stocks et fonds saisonniers sont conservés.</small>';
 panel.querySelectorAll('[data-visual-page]').forEach(b=>b.onclick=()=>{page=b.dataset.visualPage;query='';filter='Toutes';visualEditSession.key=null;render()});panel.querySelector('#visualElementChoice').onchange=e=>{if(e.target.value)selectVisualTarget(e.target.value)};panel.querySelectorAll('[data-visual-property]').forEach(input=>input.oninput=()=>{updateVisualProperty(input.dataset.visualProperty,input.type==='checkbox'?Number(input.checked):input.value);const output=panel.querySelector('#visualOutput-'+input.dataset.visualProperty);if(output)output.textContent=input.value+(input.dataset.visualProperty==='alpha'?' %':' px')});panel.querySelector('#visualReset')?.addEventListener('click',resetVisualElement);panel.querySelector('#visualSave').onclick=saveVisualEditor;panel.querySelector('#visualCancel').onclick=cancelVisualChanges;panel.querySelector('#visualExit').onclick=closeVisualEditor;
};
document.addEventListener('click',event=>{if(event.target.closest('.courses-line [data-list-quantity]'))return;if(!visualEditSession||event.target.closest('#visualEditorPanel,dialog,#globalNav,#settings,.menu-width-handle,.courses-resize-handle,[data-free-head],.notebook-position-grip'))return;if(event.target.closest('.recipe-layout-group,.side-compact-controls'))return;const target=event.target.closest('[data-site-visual-key]');if(!target)return;event.preventDefault();event.stopImmediatePropagation();selectVisualTarget(target.dataset.siteVisualKey)},true);
/* Réappliquer aussi après une recherche ou un filtre qui reconstruit les cartes. */
let siteVisualRefreshPending=false;
new MutationObserver(()=>{if(siteVisualRefreshPending)return;siteVisualRefreshPending=true;requestAnimationFrame(()=>{siteVisualRefreshPending=false;applyVisualPreferences()})}).observe($('#main'),{childList:true,subtree:true});
applyVisualPreferences();

