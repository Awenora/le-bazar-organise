/* Le mois affiché est une préférence locale commune à toutes les rubriques. */
let seasonalCurrentRequest='';
function seasonalMonthKey(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')}
applyGlobalTheme=function(){
 const key=seasonalMonthKey(month);
 document.body.classList.add('image-month','seasonal-site');
 document.body.classList.toggle('october-view',month.getMonth()===9);
 if(data.selectedCalendarMonth!==key){data.selectedCalendarMonth=key;if(!window.BazarCloud?.saveViewPreference("selectedCalendarMonth",key))save()}
 if(seasonalCurrentRequest===key)return;
 seasonalCurrentRequest=key;
 document.body.dataset.seasonMonth=key;
 if(typeof applyJuneDecoration==='function')applyJuneDecoration();
};
if(typeof data.selectedCalendarMonth==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(data.selectedCalendarMonth)){const [year,number]=data.selectedCalendarMonth.split('-').map(Number);if(year>=1900&&year<=2200)month=new Date(year,number-1,1)}
const beforeSeasonalRender=render;let seasonalDataReference=data;
render=function(){if(data!==seasonalDataReference){seasonalDataReference=data;const remembered=data.selectedCalendarMonth;if(typeof remembered==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(remembered)){const [y,m]=remembered.split('-').map(Number);if(y>=1900&&y<=2200)month=new Date(y,m-1,1)}}beforeSeasonalRender()};
renderAfterBoot();
