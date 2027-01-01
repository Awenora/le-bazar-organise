/* Préférences visuelles isolées dans une clé des sauvegardes version 1.
   Aucun brouillon n'est écrit dans data avant Enregistrer. */
const visualPilotRegistry={
 search:{selector:'.recipe-toolstrip .recipe-compact-search',label:'Recherche Recettes',min:140,max:600,alpha:73,spacing:8},
 stock:{selector:'.free-stock-card[data-free-category]',label:'Tableau Stock',min:230,max:800,alpha:79,spacing:5}
};
// La largeur de la fenêtre sert aux aperçus, pas à autoriser la personnalisation.
const mobileVisualQuery=window.matchMedia('(max-width: 700px)');
let visualViewportMode=mobileVisualQuery.matches?'mobile':'desktop';
function updateVisualViewportMode(){visualViewportMode=mobileVisualQuery.matches?'mobile':'desktop';}
mobileVisualQuery.addEventListener('change',updateVisualViewportMode);
window.addEventListener('resize',updateVisualViewportMode);
let visualEditSession=null;
function cleanVisualPreferences(value){const result={version:1,elements:{}};if(!value||typeof value!=='object')return result;for(const [key,v] of Object.entries(value.elements||{})){if(key!=='search'&&!key.startsWith('stock:'))continue;if(!v||typeof v!=='object')continue;const type=key==='search'?'search':'stock',r=visualPilotRegistry[type],p={};for(const [name,min,max] of [['width',r.min,r.max],['alpha',0,100],['spacing',0,32]])if(typeof v[name]==='number'&&Number.isFinite(v[name]))p[name]=Math.min(max,Math.max(min,v[name]));if(Object.keys(p).length)result.elements[key]=p}return result}
function visualSelector(key){return key==='search'?'#main '+visualPilotRegistry.search.selector:'#main .free-stock-card[data-free-category='+JSON.stringify(key.slice(6))+']'}
function visualStyleText(preferences){let text='';for(const [key,p] of Object.entries(cleanVisualPreferences(preferences).elements)){const search=key==='search',selector=visualSelector(key);if(search){if(p.width!==undefined)text+=selector+'{flex:0 1 '+p.width+'px!important;max-width:'+p.width+'px!important;min-width:65px!important}';if(p.alpha!==undefined)text+=selector+' #search.search{background:rgba(255,243,223,'+p.alpha/100+')!important}';if(p.spacing!==undefined)text+=selector+'{margin-right:'+(p.spacing-8)+'px!important}'}else{text+=selector+'{'+(p.width!==undefined?'width:'+p.width+'px!important;':'')+(p.alpha!==undefined?'background:rgba(255,247,233,'+p.alpha/100+')!important;':'')+(p.spacing!==undefined?'padding:'+p.spacing+'px!important;':'')+'}';if(p.spacing!==undefined)text+=selector+' .free-stock-table td{padding-top:'+Math.round(p.spacing/2)+'px!important;padding-bottom:'+Math.round(p.spacing/2)+'px!important}'}}return text}
function applyVisualPreferences(){let style=document.querySelector('#visualPreferenceStyles');if(!style){style=document.createElement('style');style.id='visualPreferenceStyles';document.head.appendChild(style)}style.textContent=visualStyleText(visualEditSession?.draft||data.visualPreferences);document.querySelectorAll('[data-visual-selected]').forEach(e=>e.removeAttribute('data-visual-selected'));if(visualEditSession?.key)document.querySelector(visualSelector(visualEditSession.key))?.setAttribute('data-visual-selected','true')}
function visualTarget(key){return document.querySelector(visualSelector(key))}
function visualValues(key){const type=key==='search'?'search':'stock',r=visualPilotRegistry[type],target=visualTarget(key),p=visualEditSession.draft.elements[key]||{};return {width:p.width??Math.round(target?.offsetWidth||(type==='search'?320:290)),alpha:p.alpha??r.alpha,spacing:p.spacing??r.spacing}}
function selectVisualTarget(key){if(!visualEditSession||!visualTarget(key))return;visualEditSession.key=key;applyVisualPreferences();renderVisualEditor()}
function startVisualEditor(){if(phoneAppearanceLocked||visualEditSession)return;$('#dialog').close();const baseline=cleanVisualPreferences(data.visualPreferences);visualEditSession={baseline,draft:structuredClone(baseline),key:null};document.body.classList.add('visual-editing');if(!['Recettes','Réserves'].includes(page)){page='Recettes';render()}applyVisualPreferences();renderVisualEditor()}
function closeVisualEditor(){
 const seasonal=visualEditSession?.seasonalMonth;
 if(seasonal){
  $('#main').inert=false;
  document.querySelector('body>header').inert=false;
 }
 visualEditSession=null;
 document.body.classList.remove('visual-editing','seasonal-sizing');
 $('#visualEditorPanel')?.remove();
 applyVisualPreferences();
 if(seasonal)$('#settings').focus();
}
function saveVisualEditor(){
 if(!visualEditSession||(phoneAppearanceLocked&&!visualEditSession.seasonalMonth))return false;
 const previous=data.visualPreferences,draft=cleanVisualPreferences(visualEditSession.draft);
 const {seasonalMonth}=visualEditSession,previousFonts=data.seasonalMonthFonts;
 const nextFonts=nextSharedMonthFonts(visualEditSession);
 if(nextFonts!==previousFonts)data.seasonalMonthFonts=nextFonts;
 if(seasonalMonth){
  data.visualPreferences={...previous};
  for(const key of ['seasonalDecorations','seasonalMonthTitles','juneDecoration']){
   if(JSON.stringify(draft[key])!==JSON.stringify(visualEditSession.baseline[key]))data.visualPreferences[key]=draft[key];
  }
 }else data.visualPreferences=draft;
 if(!save()){
  if(previousFonts===undefined)delete data.seasonalMonthFonts;
  else data.seasonalMonthFonts=previousFonts;
  if(previous===undefined)delete data.visualPreferences;
  else data.visualPreferences=previous;
  return false;
 }
 closeVisualEditor();
 return true;
}
function cancelVisualChanges(){if(!visualEditSession)return;visualEditSession.draft=structuredClone(visualEditSession.baseline);applyVisualPreferences();renderVisualEditor()}
function resetVisualElement(){if(!visualEditSession?.key)return;delete visualEditSession.draft.elements[visualEditSession.key];applyVisualPreferences();renderVisualEditor()}
function updateVisualProperty(name,value){if(!visualEditSession?.key||!['width','alpha','spacing'].includes(name))return;const key=visualEditSession.key;visualEditSession.draft.elements[key]??={};visualEditSession.draft.elements[key][name]=Number(value);visualEditSession.draft=cleanVisualPreferences(visualEditSession.draft);applyVisualPreferences()}
function renderVisualEditor(){if(!visualEditSession)return;let panel=document.querySelector('#visualEditorPanel');if(!panel){panel=document.createElement('aside');panel.id='visualEditorPanel';panel.setAttribute('aria-label','Personnaliser le site');document.body.appendChild(panel)}const key=visualEditSession.key,selected=key&&visualTarget(key),type=key==='search'?'search':'stock',r=visualPilotRegistry[type];panel.innerHTML='<h2>Personnaliser le site</h2><p>Clique sur la recherche ou sur un tableau Stock entouré de pointillés.</p><div class="visual-page-choices"><button type="button" data-visual-page="Recettes">Recettes</button><button type="button" data-visual-page="Réserves">Stock</button></div>'+(selected?'<h3>'+esc(key==='search'?r.label:'Stock · '+(selected.querySelector('h3')?.textContent||''))+'</h3>'+Object.entries(visualValues(key)).map(([name,value])=>{const labels={width:'Largeur',alpha:'Opacité du fond',spacing:key==='search'?'Espace avec les boutons':'Espacement intérieur'},min=name==='width'?r.min:0,max=name==='width'?r.max:name==='alpha'?100:32;return '<label class="visual-field">'+labels[name]+' <output id="visualOutput-'+name+'">'+value+(name==='alpha'?' %':' px')+'</output><input type="range" data-visual-property="'+name+'" aria-label="'+labels[name]+'" min="'+min+'" max="'+max+'" value="'+value+'"></label>'}).join('')+'<button type="button" id="visualReset">Restaurer les réglages d’origine de l’élément</button>':'<p class="visual-empty">Choisis un élément sur la page.'+(page==='Réserves'&&!document.querySelector(visualPilotRegistry.stock.selector)?' Aucun tableau Stock dans cette rubrique.':'')+'</p>')+'<div class="visual-editor-actions"><button type="button" id="visualSave">Enregistrer</button><button type="button" id="visualCancel">Annuler les modifications</button><button type="button" id="visualExit">Quitter sans enregistrer</button></div><small>Les réglages sont inclus dans tes sauvegardes. Les positions libres des tableaux restent disponibles.</small>';
 panel.querySelectorAll('[data-visual-page]').forEach(b=>b.onclick=()=>{page=b.dataset.visualPage;query='';filter='Toutes';visualEditSession.key=null;render()});panel.querySelectorAll('[data-visual-property]').forEach(input=>input.oninput=()=>{updateVisualProperty(input.dataset.visualProperty,input.value);panel.querySelector('#visualOutput-'+input.dataset.visualProperty).textContent=input.value+(input.dataset.visualProperty==='alpha'?' %':' px')});panel.querySelector('#visualReset')?.addEventListener('click',resetVisualElement);panel.querySelector('#visualSave').onclick=saveVisualEditor;panel.querySelector('#visualCancel').onclick=cancelVisualChanges;panel.querySelector('#visualExit').onclick=closeVisualEditor;
}
document.addEventListener('click',event=>{if(!visualEditSession||event.target.closest('#visualEditorPanel,header,dialog'))return;if(event.target.closest('[data-component-key]'))return;const target=event.target.closest(visualPilotRegistry.search.selector+','+visualPilotRegistry.stock.selector);if(!target)return;event.preventDefault();event.stopImmediatePropagation();selectVisualTarget(target.matches(visualPilotRegistry.search.selector)?'search':'stock:'+(target.dataset.stockBlock||target.dataset.freeCategory))},true);
document.addEventListener('keydown',event=>{if(visualEditSession&&event.key==='Escape'&&!$('#dialog').open){event.preventDefault();closeVisualEditor()}});
const renderBeforeVisualPreferences=render;
render=function(){renderBeforeVisualPreferences();applyVisualPreferences();if(visualEditSession)renderVisualEditor()};
const settingsBeforeVisualEditor=$('#settings').onclick;
$('#settings').onclick=function(){if(visualEditSession)closeVisualEditor();settingsBeforeVisualEditor();const row=[...document.querySelectorAll('.settings-coming')].find(e=>e.querySelector('span')?.textContent==='Personnaliser le site');if(phoneAppearanceLocked){row?.remove();return;}if(row){const button=document.createElement('button');button.type='button';button.className='settings-personalize';button.textContent='Personnaliser le site';button.onclick=startVisualEditor;row.replaceWith(button)}};
applyVisualPreferences();
/* Les poignées de largeur existantes continuent de fonctionner avec un réglage enregistré. */
const attachResizeBeforeVisual=attachMenuResize;
attachMenuResize=function(el,key,options={}){if(phoneAppearanceLocked)return;if(!key.startsWith('stock:')||options.apply)return attachResizeBeforeVisual(el,key,options);return attachResizeBeforeVisual(el,key,{...options,apply:width=>{el.style.width=width+'px';const preferences=visualEditSession?.draft||data.visualPreferences;if(preferences?.elements?.[key]?.width!==undefined){preferences.elements[key].width=width;applyVisualPreferences()}}})};
