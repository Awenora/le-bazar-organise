(function(root){'use strict';
const html=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const inlinePattern=/\*\*\*(\S[^\n]*?)\*\*\*|\*\*(\S[^\n]*?)\*\*|\+\+(\S[^\n]*?)\+\+|\*(\S[^*\n]*?)\*/g;
function inline(text){
 let output='',cursor=0;
 for(const match of text.matchAll(inlinePattern)){
  output+=html(text.slice(cursor,match.index));
  const [,both,bold,underline,italic]=match;
  output+=both?'<strong><em>'+inline(both)+'</em></strong>':bold?'<strong>'+inline(bold)+'</strong>':underline?'<u>'+inline(underline)+'</u>':'<em>'+html(italic)+'</em>';
  cursor=match.index+match[0].length;
 }
 return output+html(text.slice(cursor));
}
const ordered=/^(\d{1,4})[.)]\s+(.+)$/u;
const bullet=/^(?:[•▪●◦‣∙·‒–—*-])\s+(.+)$/u;
const heading=/^#{1,6}\s+(.+)$/u;
const time=/^(?:(?:temps|durée)\s+(?:de\s+|d['’])?)?(?:préparation|repos|pause|cuisson|total|réfrigération|refroidissement|levée|fermentation|préchauffage)\s*[:：–—-]?\s*(?=\d+(?:[,.]\d+)?\s*(?:h|min|s(?:ec)?\b|j\b))/iu;
function preparation(steps){
 const blocks=[];
 let current;
 for(const raw of (steps||[]).flatMap(line=>String(line).split(/\r?\n/u))){
  const line=raw.trim();
  if(!line){current=null;continue;}
  const number=ordered.exec(line),point=bullet.exec(line),title=heading.exec(line);
  const text=number?.[2]||point?.[1]||title?.[1]||line;
  const type=title?'h4':time.test(text)?'p':number?'ol':point?'ul':'p';
  if(!current||current.type!==type||title){
   current={type,lines:[]};blocks.push(current);
  }
  current.lines.push({text,number:number?Number(number[1]):null});
  if(title)current=null;
 }
 return blocks.map(({type,lines})=>{
  if(type==='ol')return '<ol start="'+lines[0].number+'">'+lines.map(item=>'<li value="'+item.number+'">'+inline(item.text)+'</li>').join('')+'</ol>';
  if(type==='ul')return '<ul>'+lines.map(item=>'<li>'+inline(item.text)+'</li>').join('')+'</ul>';
  return '<'+type+'>'+lines.map(item=>inline(item.text)).join('<br>')+'</'+type+'>';
 }).join('');
}
function readIngredients(value,previous=[],measures=root.BazarRecipeMeasures){
 const ingredients=[],ingredientHeadings=[],existing=new Set(previous),legacy=new Map();
 for(const line of previous){
  const normalized=measures.stripIngredientBullet(line);
  if(normalized!==line)legacy.set(normalized,legacy.has(normalized)?null:line);
 }
 for(const raw of value.split(/\r?\n/u)){
  const line=raw.trim();
  if(!line||/^#{1,6}$/u.test(line))continue;
  const text=measures.ingredientHeading(line);
  if(text)ingredientHeadings.push({before:ingredients.length,text});
  else if(existing.has(line))ingredients.push(line);
  else{
   const ingredient=measures.stripIngredientBullet(line);
   if(ingredient)ingredients.push(legacy.get(ingredient)||ingredient);
  }
 }
 return {ingredients,ingredientHeadings};
}
function writeIngredients(recipe){
 const lines=[...(recipe?.ingredients||[])];
 for(const {before,text} of [...(recipe?.ingredientHeadings||[])].reverse())lines.splice(before,0,'# '+text);
 return lines.join('\n');
}
function ingredientsHTML(value){
 const measures=root.BazarRecipeMeasures;
 return value.split(/\r?\n/u).map(line=>{
  const label=measures.ingredientHeading(line);
  return label?'<h4>'+html(label)+'</h4>':'<p>'+(html(measures.stripIngredientBullet(line))||'<br>')+'</p>';
 }).join('');
}
function writingText(container,ingredients=false){
 function read(node,orderedIndex=null){
  if(node.nodeType===3)return node.textContent.replace(/\u00a0/g,' ');
  if(node.nodeType!==1||/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|OBJECT)$/u.test(node.tagName))return '';
  const tag=node.tagName,style=node.style||{};
  if(tag==='BR')return '\n';
  if(tag==='OL'||tag==='UL'){
   let number=tag==='OL'?Number(node.getAttribute('start')||1):null;
   const items=[...node.children].map(child=>{
    if(number!==null&&child.hasAttribute('value'))number=Number(child.getAttribute('value'));
    return read(child,number===null?null:number++);
   });
   return '\n'+items.join('')+'\n';
  }
  let text=[...node.childNodes].map(child=>read(child)).join('');
  if(!ingredients&&text.trim()){
   // Formatting from the browser and pasted documents follows the same storage format.
   const wrap=mark=>{text=text.split('\n').map(line=>line.replace(/\S(?:.*\S)?/u,content=>mark+content+mark)).join('\n');};
   if(/^(B|STRONG)$/u.test(tag)||/^(bold|[6-9]00)$/u.test(style.fontWeight))wrap('**');
   if(/^(I|EM)$/u.test(tag)||style.fontStyle==='italic')wrap('*');
   if(tag==='U'||(style.textDecorationLine||style.textDecoration||'').includes('underline'))wrap('++');
  }
  if(/^H[1-6]$/u.test(tag))return text.trim()?'\n\n# '+text.trim()+'\n\n':'\n';
  if(tag==='LI')return text.trim()?(ingredients?'':orderedIndex===null?'- ':orderedIndex+'. ')+text.trim()+'\n':'';
  if(/^(P|DIV|SECTION|ARTICLE|BLOCKQUOTE)$/u.test(tag)){
   return (ingredients?'\n':'\n\n')+text.trim();
  }
  return text;
 }
 return [...container.childNodes].map(node=>read(node)).join('').replace(/\n{3,}/g,'\n\n').trim();
}
function ingredientAtCursor(field){
 const selection=field.ownerDocument.getSelection();
 if(!selection?.isCollapsed||!selection.rangeCount)return null;
 const range=selection.getRangeAt(0),node=range.startContainer;
 if(node.nodeType!==3||!field.contains(node)||node.parentElement.closest('h1,h2,h3,h4,h5,h6'))return null;
 const line=node.textContent;
 if(range.startOffset!==line.length)return null;
 return {text:line,replace(start,end,value){
  range.setStart(node,start);range.setEnd(node,end);
  field.ownerDocument.execCommand('insertText',false,value);
  return line.slice(0,start)+value+line.slice(end);
 }};
}
function bindResize(field){
 const handle=field.parentElement.querySelector('.recipe-writing-resize');
 let startY=0,startHeight=0;
 const setHeight=height=>{field.style.minHeight=Math.max(108,height)+'px';};
 handle.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  event.preventDefault();
  startY=event.clientY;startHeight=field.getBoundingClientRect().height;
  handle.setPointerCapture(event.pointerId);
 });
 handle.addEventListener('pointermove',event=>{
  if(handle.hasPointerCapture(event.pointerId))setHeight(startHeight+event.clientY-startY);
 });
 handle.addEventListener('keydown',event=>{
  if(event.key!=='ArrowUp'&&event.key!=='ArrowDown')return;
  event.preventDefault();
  setHeight((parseFloat(getComputedStyle(field).minHeight)||field.offsetHeight)+(event.key==='ArrowDown'?24:-24));
 });
}
const toolbarSessions=new WeakMap();
function bind(form){
 const ingredients=form.querySelector('#newRecipeIngredients'),steps=form.querySelector('#newRecipeSteps');
 const document=form.ownerDocument;
 const command={
  text:['formatBlock','p'],heading:['formatBlock','h4'],
  number:['insertOrderedList'],bullet:['insertUnorderedList'],
  bold:['bold'],italic:['italic'],underline:['underline']
 };
 const selections=new WeakMap(),original=new WeakMap();
 function selectionIn(field){
  const selection=document.getSelection();
  return selection.rangeCount&&field.contains(selection.anchorNode)&&field.contains(selection.focusNode)?selection.getRangeAt(0):null;
 }
 function focusWriting(field){
  const range=selectionIn(field)||selections.get(field);
  field.focus({preventScroll:true});
  if(range&&field.contains(range.commonAncestorContainer)){
   const selection=document.getSelection();
   selection.removeAllRanges();selection.addRange(range);
  }
 }
 for(const field of [ingredients,steps]){
  bindResize(field);
  field.addEventListener('focusout',()=>{
   const range=selectionIn(field);
   if(range)selections.set(field,range.cloneRange());
  });
  field.addEventListener('paste',event=>{
   const clipboard=event.clipboardData;
   if(!clipboard)return;
   event.preventDefault();
   const template=document.createElement('template');
   const markup=clipboard.getData('text/html');
   if(markup)template.innerHTML=markup;
   const isIngredients=field===ingredients;
   const text=(markup&&writingText(template.content,isIngredients))||clipboard.getData('text/plain');
   if(!text)return;
   if(!markup&&!text.includes('\n')&&!root.BazarRecipeMeasures.ingredientHeading(text)){
    document.execCommand('insertText',false,text);
    return;
   }
   const safe=isIngredients?ingredientsHTML(text):preparation(text.split(/\r?\n/u));
   document.execCommand('insertHTML',false,safe);
  });
  // Pasted text uses the same restricted vocabulary. Dragging HTML into a field
  // would otherwise let the browser bypass the clipboard sanitizer.
  field.addEventListener('drop',event=>{
   if(event.dataTransfer?.types.includes('text/html'))event.preventDefault();
  });
 }
 const buttons=[...form.querySelectorAll('[data-recipe-format]')];
 const fieldFor=button=>button.dataset.recipeField==='ingredients'?ingredients:steps;
 function refreshFormats(){
  const field=selectionIn(ingredients)?ingredients:selectionIn(steps)?steps:null;
  const block=field?String(document.queryCommandValue('formatBlock')).toLowerCase():'';
  const numbered=field===steps&&document.queryCommandState('insertOrderedList');
  const bulleted=field===steps&&document.queryCommandState('insertUnorderedList');
  const active={
   text:!!field&&!/^h[1-6]$/u.test(block)&&!numbered&&!bulleted,
   heading:/^h[1-6]$/u.test(block),number:numbered,bullet:bulleted,
   bold:field===steps&&document.queryCommandState('bold'),
   italic:field===steps&&document.queryCommandState('italic'),
   underline:field===steps&&document.queryCommandState('underline')
  };
  for(const button of buttons){
   const pressed=String(fieldFor(button)===field&&!!active[button.dataset.recipeFormat]);
   if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
  }
 }
 const dialog=form.closest('dialog');
 toolbarSessions.get(dialog)?.abort();
 const session=new AbortController(),{signal}=session;
 toolbarSessions.set(dialog,session);
 document.addEventListener('selectionchange',refreshFormats,{signal});
 dialog.addEventListener('close',()=>{if(!dialog.open)session.abort();},{signal});
 for(const button of buttons){
  button.addEventListener('pointerdown',event=>event.preventDefault());
  button.onclick=()=>{
   const [action,value]=command[button.dataset.recipeFormat];
   focusWriting(fieldFor(button));
   document.execCommand(action,false,value);
   refreshFormats();
  };
 }
 function load(recipe){
  const ingredientText=writeIngredients(recipe);
  const preparationText=(recipe?.steps||[]).join('\n');
  ingredients.innerHTML=ingredientsHTML(ingredientText);
  steps.innerHTML=preparation(recipe?.steps)||'<p><br></p>';
  for(const [field,text] of [[ingredients,ingredientText],[steps,preparationText]]){
   original.set(field,{text,markup:field.innerHTML});
   selections.delete(field);
  }
  refreshFormats();
 }
 function value(field){
  const before=original.get(field);
  return before?.markup===field.innerHTML?before.text:writingText(field,field===ingredients);
 }
 return {load,ingredients:()=>value(ingredients),steps:()=>value(steps)};
}
const api={preparation,readIngredients,writeIngredients,ingredientAtCursor,bind};
root.BazarRecipeWriting=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
