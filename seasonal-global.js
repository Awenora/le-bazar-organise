/* Un paysage fixe partagé par toutes les rubriques. */
let seasonalCurrentRequest='',seasonalApplied='',seasonalLoading=new Map();
function seasonalMonthKey(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')}
function applySeasonalBackground(image,key){const config=window.BAZAR_THEME||{},monthNumber=month.getMonth()+1;if(key!==seasonalMonthKey(month))return;const source=image?'url('+JSON.stringify(image)+')':'none';if(seasonalApplied===key+'|'+source)return;document.body.style.backgroundImage=source;document.body.style.backgroundColor=config.fallback?.color||'#d3c2aa';document.body.style.backgroundSize=config.monthSettings?.[monthNumber]?.size||config.size||'cover';document.body.style.backgroundPosition=config.monthSettings?.[monthNumber]?.position||config.position||'center center';document.body.style.backgroundAttachment='fixed';document.body.style.backgroundRepeat='no-repeat';document.body.dataset.seasonMonth=key;document.body.classList.add('image-month','seasonal-site');document.body.classList.toggle('october-view',monthNumber===9+1);seasonalApplied=key+'|'+source}
function loadSeasonalImage(url){if(!url)return Promise.resolve(false);if(seasonalLoading.has(url))return seasonalLoading.get(url);const result=new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(true);image.onerror=()=>resolve(false);image.src=url});seasonalLoading.set(url,result);return result}
applyGlobalTheme=function(){
 const key=seasonalMonthKey(month),config=window.BAZAR_THEME||{},url=config.months?.[month.getMonth()+1];
 document.body.classList.add('image-month','seasonal-site');
 document.body.classList.toggle('october-view',month.getMonth()===9);
 if(data.selectedCalendarMonth!==key){data.selectedCalendarMonth=key;if(!window.BazarCloud?.saveViewPreference("selectedCalendarMonth",key))save()}
 if(seasonalCurrentRequest===key)return;
 seasonalCurrentRequest=key;
 applySeasonalBackground(null,key);
 if(window.BAZAR_PHONE&&url&&typeof applyJuneDecoration==='function')return;
 (async()=>{
  const optimized=seasonalAsset(url),fallback=seasonalAsset(config.fallback?.image);
  const image=await loadSeasonalImage(optimized)?optimized:
   optimized!==url&&await loadSeasonalImage(url)?url:await loadSeasonalImage(fallback)?fallback:null;
  if(seasonalCurrentRequest===key)applySeasonalBackground(image,key);
 })();
};
if(typeof data.selectedCalendarMonth==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(data.selectedCalendarMonth)){const [year,number]=data.selectedCalendarMonth.split('-').map(Number);if(year>=1900&&year<=2200)month=new Date(year,number-1,1)}
const beforeSeasonalRender=render;let seasonalDataReference=data;
render=function(){if(data!==seasonalDataReference){seasonalDataReference=data;const remembered=data.selectedCalendarMonth;if(typeof remembered==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(remembered)){const [y,m]=remembered.split('-').map(Number);if(y>=1900&&y<=2200)month=new Date(y,m-1,1)}}beforeSeasonalRender()};
renderAfterBoot();
