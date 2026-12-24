(function(root){'use strict';
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'oe').toLowerCase().replace(/[^a-z0-9/]/g,'');
const uid=p=>p+'-'+(root.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));
const tableSeeds=[['fridge','Réfrigérateur','🧊',0],['freezer','Congélateur','❄️',0],['tins','Conserves','🥫',1],['drinks','Boissons','🧃',1],['pasta','Pâtes','🍝',1],['vegetables','Légumes de réserve','🥔',2],['cleaning','Produits d’entretien','🧼',2],['cat','Coin chat','🐈',2]];
// Only the user's declared inventory, never the whole catalogue.
const inventorySeeds=[
 ['fridge','Beurre doux pour petit déjeuner',4,'pièce','', ['Beurre Dejeuner','Beurre doux petit déj']],
 ['fridge','Beurre pour gâteaux',3,'pièce','',['Beurre Gateau','Beurre gâteau']],
 ['fridge','Jambon blanc',2,'paquet','8 tranches',[]],['fridge','Tranches de poulet',1,'paquet','',[]],['fridge','Gouda en tranches',6,'pièce','', ['Fromages sandwich Gouda']],['fridge','Cancoillotte',1,'pot','',[]],['fridge','St Môret',2,'pot','Familial',[]],['fridge','Patates douces',null,'','',[]],['fridge','Brocolis',null,'','',[]],['fridge','Aubergines',null,'','',[]],['fridge','Tomates cerises',1,'boîte','250 g',[]],['fridge','Poulet chicken',2,'produit','Appellation provisoire',[]],['fridge','Tarte flambée',1,'pièce','', ['Tarte Flambées']],['fridge',"Sauce Bouton d’Or",null,'','',[]],['fridge','Sauce aïoli',null,'','',['Aïoli']],['fridge','Sauce bourguignonne',null,'','',[]],['fridge','Autres sauces en petits pots de verre',null,'','À compléter',[]],['fridge','Dessert stracciatella Lidl',1,'pot','',['Seau stracciatella']],
 ['freezer','Crêpes au jambon',1,'paquet','',[]],['freezer','Brandade de morue Intermarché',2,'produit','',['Brandade de morue','Brandade de Morue 4€']],['freezer','Haricots verts',1,'sac','',['Haricot vert']],['freezer','Cordons-bleus',0.5,'paquet','',[]],['freezer','Reste de plat aux aubergines et porc haché',null,'','Un reste identifié ; quantité exacte à préciser',[]],
 ['tins','Petits pois',null,'','',[]],['tins','Flageolets',null,'','',[]],['tins','Haricots blancs à la tomate',null,'','',['Haricots blancs tomates']],['tins','Couscous',null,'','',['Couscous légumes']],
 ['drinks','Fuze Tea',null,'','',[]],['drinks','Ice Tea',null,'','',[]],['drinks','Capri-Sun',null,'','',['Capri Sun']],
 ['vegetables','Oignons',null,'','',[]],['vegetables','Pommes de terre classiques',null,'','',['Pommes de terre']],['vegetables','Pommes de terre à salade',null,'','',[]],
 ['cleaning','Lessive',null,'','',[]],['cleaning','Éponges',null,'','',[]],['cleaning','Sacs-poubelle',null,'','',[]],['cleaning','Essuie-tout',null,'','',['Essuie tout']],['cleaning','Produits et matières premières pour fabriquer les produits ménagers',null,'','À compléter',[]],['cleaning','Cristaux de sel',null,'','',[]],
 ['cat','Croquettes',null,'','',['Croquettes stérilisées']],['cat','Pâtées',null,'','',['Pâtée sachets']],['cat','Litière',null,'','',['Litière Végétale Agglomérante Canaillou']]
];
const isPasta=name=>/spaghetti|coquillett|macaroni|\bpenne\b|fusilli|farfalle|linguine|tagliatelle|nouilles|ravioli|\bpates\b/.test(String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase())&&!/feuillete|brisee|pizza|sablee/.test(key(name));
function ensure(d){const state=d.familyShopping;state.stockRooms??={version:1,tables:[],deletedItems:[],seedAudit:{}};const rooms=state.stockRooms;rooms.deletedItems??=[];rooms.seedAudit??={};if(rooms.seededVersion===1)return rooms;
 const utility=state.locations.find(l=>l.id==='utility')||state.locations.find(l=>key(l.name)==='buanderie');if(!utility)throw Error('Le lieu Buanderie est introuvable.');
 const defaults=['utility','kitchen','bathroom','dressing'];state.locations.sort((a,b)=>(defaults.indexOf(a.id)<0?99:defaults.indexOf(a.id))-(defaults.indexOf(b.id)<0?99:defaults.indexOf(b.id)));
 const kitchen=state.locations.find(l=>l.id==='kitchen');if(kitchen?.emoji==='🍽️')kitchen.emoji='🍳';
 for(const [slug,name,emoji,column]of tableSeeds){const id='utility-'+slug;if(!rooms.tables.some(t=>t.id===id))rooms.tables.push({id,locationId:utility.id,name,emoji,column,order:rooms.tables.filter(t=>t.column===column&&t.locationId===utility.id).length,referencePasta:slug==='pasta'});}
 const used=new Set();for(const [slug,name,quantity,unit,format,aliases]of inventorySeeds){const tableId='utility-'+slug,names=[name,...aliases].map(key),matches=d.inventory.items.filter(i=>!used.has(i.id)&&names.includes(key(i.name))&&(!format||!i.format||key(i.format)===key(format)));let item=matches.length===1?matches[0]:null;if(item){rooms.seedAudit[item.id]=JSON.parse(JSON.stringify(item));used.add(item.id);}else{item={id:uid('stock'),key:uid('ingredient'),name,legacyKeys:[],links:[]};const category=d.inventory.categories.find(c=>key(c.name)===key(slug==='fridge'?'Produits laitiers':slug==='freezer'?'Surgelés':slug==='cat'?'Animaux':'Sans catégorie'));let fallback=d.inventory.categories.find(c=>c.id==='stock-room-unclassified');if(!category&&!fallback){fallback={id:'stock-room-unclassified',name:'Sans catégorie'};d.inventory.categories.push(fallback);}item.categoryId=category?.id||fallback.id;d.inventory.items.push(item);used.add(item.id);}Object.assign(item,{locationId:utility.id,tableId,quantity,unit:unit||item.unit||'',format:format||item.format||''});if(!item.catalogId){const products=d.shoppingCatalog.filter(p=>names.includes(key(p.name)));if(products.length===1)item.catalogId=products[0].id;}}
 // Previously counted pasta remains counted; catalogue references are not stock rows.
 for(const item of d.inventory.items)if(!item.tableId&&!item.locationId&&isPasta(item.name)){rooms.seedAudit[item.id]??=JSON.parse(JSON.stringify(item));item.locationId=utility.id;item.tableId='utility-pasta';}
 for(const location of state.locations){const prior=d.inventory.items.filter(i=>i.locationId===location.id&&!i.tableId);if(!prior.length)continue;const table={id:uid('stock-table'),locationId:location.id,name:'Produits déjà inventoriés',emoji:'📦',column:0,order:99};rooms.tables.push(table);for(const item of prior)item.tableId=table.id;}
 rooms.seededVersion=1;return rooms;
}
function tableItems(d,id){return d.inventory.items.filter(i=>i.tableId===id).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'fr',{sensitivity:'base',numeric:true}));}
function addTable(d,values){const rooms=ensure(d);if(!d.familyShopping.locations.some(l=>l.id===values.locationId))throw Error('Lieu introuvable.');const name=String(values.name||'').trim();if(!name)throw Error('Indique un titre.');const t={id:uid('stock-table'),locationId:values.locationId,name,emoji:values.emoji||'📦',column:Math.max(0,Math.min(2,Number(values.column)||0)),order:rooms.tables.filter(t=>t.locationId===values.locationId&&!t.deletedAt).length};rooms.tables.push(t);return t;}
function removeTable(d,id,targetId){const rooms=ensure(d),table=rooms.tables.find(t=>t.id===id),items=tableItems(d,id),target=rooms.tables.find(t=>t.id===targetId&&!t.deletedAt&&t.id!==id);if(!table)throw Error('Tableau introuvable.');if(items.length&&!target)throw Error('Choisis le tableau qui recevra les produits.');for(const i of items){i.tableId=target.id;i.locationId=target.locationId;}table.deletedAt=new Date().toISOString();return {table:JSON.parse(JSON.stringify(table)),items:items.map(i=>i.id),targetId:target?.id};}
function searchWords(value){
 return String(value??'').normalize('NFD').replace(/\p{M}/gu,'').replace(/œ/gi,'oe').toLowerCase().match(/[a-z0-9]+/g)||[];
}
function search(d,query,{cardOf,placeOf}){
 const terms=searchWords(query);
 if(!terms.length)return [];
 const rank=value=>{
  const words=searchWords(value);
  if(!terms.every(term=>words.some(word=>word.startsWith(term))))return Infinity;
  return words[0].startsWith(terms[0])?0:1;
 };
 return (d.inventory?.items||[]).flatMap(row=>{
  const product=cardOf(row),name=product?.name||row.name;
  const score=Math.min(rank(name),2+rank(row.legacyStockName||row.name),
   ...String(product?.aliases||'').split(/[,;\n]/).map(alias=>2+rank(alias)),
   4+rank([product?.brand,product?.purchaseFormat,row.note].filter(Boolean).join(' ')));
  if(!Number.isFinite(score))return [];
  return [{row,name,score,place:placeOf(row),count:root.BazarPurchaseStock.countDetails(row,product)}];
 }).sort((a,b)=>a.score-b.score||a.name.localeCompare(b.name,'fr'));
}
const api={key,uid,ensure,tableItems,search,addTable,removeTable,isPasta,tableSeeds,inventorySeeds};root.BazarStockRooms=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
