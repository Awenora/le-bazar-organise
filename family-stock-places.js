/* One inventory, presented by location. Former category layouts remain in preferences. */
function familyStockItemDialog(id,catalogId){
 const item=data.inventory.items.find(i=>i.id===id);
 const p=data.shoppingCatalog.find(p=>p.id===(catalogId||item?.catalogId));
 const catalogue=item?stockRoomCatalogueProduct(item):familyShop.officialReference(data,p?.id);
 const model=window.BazarCatalogueFamille,managed=model.stockUnit(catalogue);
 const name=catalogue?.name||item?.name||p?.name||'',location=item?.locationId||'';
 const count=item&&window.BazarPurchaseStock.countDetails(item,catalogue);
 const review=managed&&count?.quantity>0&&(!count.usesCatalogue||count.incompatible);
 const countUnit=review?count.unit:managed||item?.unit||'';
 const equivalent=review&&count.confirmed?window.BazarCoursesOrganisation.convert(count.quantity,count.unit,managed,catalogue,item):null;
 familyModal('<h2>'+esc(item?'Modifier le Stock':'Ajouter au Stock')+'</h2><form id="familyStockForm"><label>Produit<input name="name" '+(catalogue?'readonly':'')+' required value="'+esc(name)+'"></label>'+
  '<label>Lieu<select name="locationId" required><option value="">Choisir…</option>'+familyState().locations.map(l=>'<option value="'+esc(l.id)+'" '+(l.id===location?'selected':'')+'>'+esc(l.name)+'</option>').join('')+'</select></label>'+
  '<label>Stock réel (facultatif)<input name="quantity" type="number" min="0" step="any" value="'+esc(item?.quantity??'')+'" placeholder="Non renseigné"></label>'+
  '<label>Unité / format<input name="unit" '+(managed?'readonly':'')+' value="'+esc(countUnit)+'" placeholder="À renseigner"></label>'+
  (Number.isFinite(equivalent)?'<p>Équivalent selon le Catalogue : '+esc(new Intl.NumberFormat('fr-FR',{maximumFractionDigits:6}).format(equivalent))+' '+esc(managed)+'.</p>':'')+
  (review?'<label><input name="confirmCatalogueUnit" type="checkbox"> La quantité saisie correspond à cette unité du Catalogue : '+esc(managed)+'</label>':'')+
  '<div data-stock-restock></div>'+(item&&!catalogue?'<button type="button" id="srLinkFromEdit">Rattacher au catalogue</button>':'')+
  '<button>Enregistrer</button><button type="button" data-family-close>Annuler</button></form>');
 const form=$('#familyStockForm'),unit=form.elements.unit,restock=form.querySelector('[data-stock-restock]');
 function showRestock(product,reference){
  const officialUnit=model.stockUnit(reference);
  const showStore=!officialUnit||!reference?.store;
  restock.innerHTML=product?restockFields(product,showStore)+(!showStore?'<input type="hidden" name="store" value="'+esc(reference.store)+'">':''):'';
  if(product)restockBindForm(form);
 }
 showRestock(p||catalogue,catalogue);
 let selectedProduct=()=>null,suggestedUnit='';
 if(!catalogue){
  const input=form.elements.name;
  selectedProduct=catalogueProductInput(input,{choose:product=>{
   input.value=product.name;
   suggestedUnit=model.stockUnit(product);
   if(!item||!item.quantity||!unit.value){unit.value=suggestedUnit;unit.readOnly=!!suggestedUnit;}
   showRestock(product,product);
  }});
  input.addEventListener('input',()=>{
   if(unit.readOnly&&unit.value===suggestedUnit){unit.value=item?.unit||'';unit.readOnly=false;}
   if(restock.querySelector('.restock-config')?.dataset.restockProduct!==(p?.id||''))showRestock(p,null);
  });
 }
 const link=$('#srLinkFromEdit');if(link)link.onclick=()=>stockSimpleTableProduct(item.tableId,item.id);
 form.onsubmit=e=>{
  e.preventDefault();
  const values=new FormData(form),selected=selectedProduct();
  if(familyCommit(()=>{
   const reference=catalogue||selected,product=selected||p||reference,mode=values.get('restockMode'),config=product?.restock;
   const inv=stockTools.ensure(data),quantity=values.get('quantity')===''?null:Number(values.get('quantity'));
   const tableId=values.get('tableId');
   const matches=reference&&tableId?inv.items.filter(row=>row.id!==id&&row.tableId===tableId&&stockRoomCatalogueProduct(row)?.id===reference.id):[];
   if(matches.length>1||item&&selected&&matches.length)throw Error('Ce produit est déjà lié dans ce tableau.');
   if(product&&mode&&(mode!==(config?.mode||'manual')||mode==='automatic'&&(Number(values.get('restockThreshold'))!==config?.threshold||Number(values.get('restockQuantity'))!==config?.quantity)))
    restockSaveConfig(product,form,reference||product);
   if(!item&&matches.length){if(quantity!==null)stockRoomSetCount(matches[0],quantity,reference);return;}
   let category=(item&&inv.categories.find(c=>c.id===item.categoryId))||inv.categories.find(c=>c.name===(product?.family||'Sans catégorie'));
   if(!category){category={id:familyShop.id('stock-category'),name:product?.family||'Sans catégorie'};inv.categories.push(category);}
   const target=item||{id:familyShop.id('stock'),key:familyShop.id('ingredient'),links:[],legacyKeys:[],categoryId:category.id};
   const counted=!item||quantity!==item.quantity;
   target.locationId=String(values.get('locationId')||'');
   if(!managed)target.unit=String(values.get('unit')||'').trim();
   if(typeof stockRoomApplyForm==='function'&&tableId)stockRoomApplyForm(target,values);
   if(selected&&item){
    window.BazarStockCommercialLinks.assign(target,selected);
    window.BazarStockCommercialLinks.canonicalize(data,target.catalogId);
   }
   else target.name=reference?.name||String(values.get('name')).trim();
   if(!item&&reference)target.catalogId=reference.id;
   const officialUnit=model.stockUnit(reference);
   const confirmed=values.has('confirmCatalogueUnit')&&quantity!==null;
   if(counted||confirmed)stockRoomSetCount(target,quantity,officialUnit?reference:null,confirmed);
   if(!item)inv.items.push(target);
  },false)){familyClose();if(page==='Réserves')reserves();}
 };
}
const familyPlaceDefaults={title:'',emoji:'',fontFamily:'Segoe UI',fontWeight:400,titleSize:18,titleColor:'#493322',rowSpace:7,colGap:6,quantityWidth:64,formatWidth:85,buyWidth:150,background:'#fff5e2',alpha:86,color:'#392d24',fontSize:15,radius:12,separators:true,separatorColor:'#b79c7c',stripeOdd:'#fff6e4',stripeEven:'#f3e5d0',padding:12};
function familyPlaceBase(){const old=(visualEditSession?.draft||data.visualPreferences)?.elements?.['stock:all']||{},out={...familyPlaceDefaults};for(const key of ['fontSize','titleSize','titleColor','color','background','alpha','radius','separators'])if(old[key]!==undefined)out[key]=old[key];if(old.spacing!==undefined)out.padding=old.spacing;if(old.colGap!==undefined)out.colGap=old.colGap;return out;}
function familyCleanVisual(raw){const out={modes:{desktop:{},mobile:{}}};for(const mode of ['desktop','mobile'])for(const [id,p]of Object.entries(raw?.modes?.[mode]||{})){const v={};for(const [k,min,max]of [['fontWeight',100,900],['titleSize',10,40],['rowSpace',0,35],['colGap',0,30],['quantityWidth',35,200],['formatWidth',40,300],['buyWidth',100,260],['alpha',0,100],['fontSize',10,32],['radius',0,40],['padding',0,40]])if(Number.isFinite(p[k]))v[k]=Math.max(min,Math.min(max,p[k]));for(const k of ['title','emoji'])if(typeof p[k]==='string')v[k]=p[k].slice(0,k==='emoji'?15:100);for(const k of ['background','color','titleColor','separatorColor','stripeOdd','stripeEven'])if(/^#[0-9a-f]{6}$/i.test(p[k]||''))v[k]=p[k];if(typeof p.separators==='boolean')v.separators=p.separators;if(['Segoe UI','Arial','Verdana','Tahoma','Georgia'].includes(p.fontFamily))v.fontFamily=p.fontFamily;out.modes[mode][id]=v;}return out;}
const familyCleanBefore=cleanVisualPreferences;
cleanVisualPreferences=function(v){const out=familyCleanBefore(v);if(v?.familyShoppingVisual)out.familyShoppingVisual=familyCleanVisual(v.familyShoppingVisual);return out;};
