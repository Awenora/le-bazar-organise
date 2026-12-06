export const fields={name:'Produit',brand:'Marque',defaultPlace:'Lieu de rangement',defaultTable:'Tableau de rangement',stockHint:'En stock',restockHint:'Restock',minimumHint:'Quantité min',store:'Magasin',aisle:'Rayon',aliases:'Synonymes utiles',pack:'Conditionnement',format:'Format',commercialReference:'Référence commerciale',commercialUrl:'Lien commercial',restockBuyQuantity:'Quantité à acheter',restockBuyUnit:'Unité à acheter'};
export const normal=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'oe').toLowerCase().replace(/[^a-z0-9]/g,'');
let library;
export function excel(){return library??=new Promise((resolve,reject)=>{
 const script=document.createElement('script');script.src='./vendor/exceljs.min.js';script.onload=()=>resolve(globalThis.ExcelJS);script.onerror=()=>{library=null;reject(Error('La bibliothèque Excel locale ne peut pas être chargée.'));};document.head.append(script);
});}
function value(cell){const v=cell.value;if(v==null)return '';if(typeof v==='object'){if('formula'in v||'sharedFormula'in v)throw Error('Les colonnes du catalogue doivent contenir des valeurs, pas des formules.');if(v.richText)return v.richText.map(x=>x.text).join('');if(v.text!==undefined)return v.text;throw Error('Type de cellule Excel non pris en charge.');}return v;}
export async function readExcel(file){
 if(!/\.xlsx$/i.test(file.name))throw Error('Choisis un fichier Excel .xlsx.');if(file.size>8*1024*1024)throw Error('Le fichier dépasse 8 Mo.');
 const Excel=await excel(),wb=new Excel.Workbook();await wb.xlsx.load(await file.arrayBuffer());
 const sheet=wb.getWorksheet('Catalogue')||(wb.worksheets.length===1?wb.worksheets[0]:null);
 if(!sheet)throw Error('Le fichier doit contenir un onglet Catalogue.');if(sheet.rowCount>10001||sheet.columnCount>100)throw Error('Le catalogue dépasse les limites de taille.');
 const mapping=new Map(),used=new Set(),headers=[];
 const names=new Map(Object.entries(fields).map(([key,label])=>[normal(label),key]));names.set('synonymes','aliases');names.set('unite','format');
 for(let c=1;c<=sheet.columnCount;c++){
  const header=String(value(sheet.getCell(1,c))).trim();if(!header)continue;
  const normalized=normal(header);if(used.has(normalized))throw Error('Deux colonnes portent le même nom : '+header);used.add(normalized);
  const field=['idproduit','identifiantproduit','id'].includes(normalized)?'id':names.get(normalized);
  if(field&&[...mapping.values()].some(x=>x.field===field))throw Error('Deux colonnes désignent le même champ : '+header);
  mapping.set(c,{field,header});headers.push(header);
 }
 if(![...mapping.values()].some(x=>x.field==='name'))throw Error('La colonne Produit est obligatoire.');
 const rows=[];
 for(let r=2;r<=sheet.rowCount;r++){
  const row={rowNumber:r,customFields:{}};let nonempty=false;
  for(const [c,{field,header}]of mapping){const v=value(sheet.getCell(r,c));if(v!==''&&v!==null)nonempty=true;if(field)row[field]=v;else row.customFields[header]=v;}
  if(nonempty)rows.push(row);
 }
 return {rows,headers};
}
export async function exportExcel(products){
 const Excel=await excel(),wb=new Excel.Workbook(),sheet=wb.addWorksheet('Catalogue');
 const extra=[...new Set(products.flatMap(p=>Object.keys(p.customFields||{})))].sort();
 sheet.addRow(['ID produit',...Object.values(fields),...extra]);
 for(const p of products.filter(p=>p.active!==false))sheet.addRow([p.id,...Object.keys(fields).map(k=>p[k]??''),...extra.map(k=>p.customFields?.[k]??'')]);
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF315541'}};
 sheet.views=[{state:'frozen',ySplit:1}];sheet.autoFilter={from:'A1',to:{row:sheet.rowCount,column:sheet.columnCount}};
 sheet.columns.forEach((c,i)=>c.width=i===0?39:i===1?32:24);
 return new Blob([await wb.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
