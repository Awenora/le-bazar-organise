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
 const ingredients=[],ingredientHeadings=[],existing=new Set(previous);
 for(const raw of value.split(/\r?\n/u)){
  const line=raw.trim();
  if(!line||/^#{1,6}$/u.test(line))continue;
  const text=measures.ingredientHeading(line);
  if(text)ingredientHeadings.push({before:ingredients.length,text});
  else if(existing.has(line))ingredients.push(line);
  else{
   const ingredient=measures.stripIngredientBullet(line);
   if(ingredient)ingredients.push(ingredient);
  }
 }
 return {ingredients,ingredientHeadings};
}
function writeIngredients(recipe){
 const lines=[...(recipe?.ingredients||[])];
 for(const {before,text} of [...(recipe?.ingredientHeadings||[])].reverse())lines.splice(before,0,'# '+text);
 return lines.join('\n');
}
function clipboardPreparation(document,markup){
 const template=document.createElement('template');template.innerHTML=markup;
 function read(node,orderedIndex){
  if(node.nodeType===3)return node.textContent.replace(/\s+/gu,' ');
  if(node.nodeType!==1||/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|OBJECT)$/u.test(node.tagName))return '';
  const tag=node.tagName,style=node.style||{};
  if(tag==='BR')return '\n';
  if(tag==='OL'||tag==='UL'){
   const start=tag==='OL'?Number(node.getAttribute('start')||1):null;
   return '\n'+[...node.children].map((child,index)=>read(child,start===null?null:start+index)).join('')+'\n';
  }
  let text=[...node.childNodes].map(child=>read(child,null)).join('');
  if(!text.trim())return '';
  if(/^(B|STRONG)$/u.test(tag)||/^(bold|[6-9]00)$/u.test(style.fontWeight))text='**'+text.trim()+'**';
  if(/^(I|EM)$/u.test(tag)||style.fontStyle==='italic')text='*'+text.trim()+'*';
  if(tag==='U'||(style.textDecorationLine||style.textDecoration||'').includes('underline'))text='++'+text.trim()+'++';
  if(/^H[1-6]$/u.test(tag))return '\n\n# '+text.trim()+'\n\n';
  if(tag==='LI')return (orderedIndex===null?'- ':(Number(node.getAttribute('value'))||orderedIndex)+'. ')+text.trim()+'\n';
  if(/^(P|DIV|SECTION|ARTICLE|BLOCKQUOTE)$/u.test(tag))return '\n\n'+text.trim()+'\n\n';
  return text;
 }
 return [...template.content.childNodes].map(node=>read(node,null)).join('').replace(/\n{3,}/g,'\n\n').trim();
}
function bind(form){
 const ingredients=form.querySelector('#newRecipeIngredients'),steps=form.querySelector('#newRecipeSteps');
 function lineFormat(field,format){
  const value=field.value,start=field.selectionStart,end=field.selectionEnd;
  const first=start?value.lastIndexOf('\n',start-1)+1:0;
  const edge=end>start&&value[end-1]==='\n'?end-1:end;
  const last=value.indexOf('\n',edge),limit=last<0?value.length:last;
  let number=0;
  const text=value.slice(first,limit).split('\n').map(line=>{
   const plain=line.replace(/^\s*(?:#{1,6}\s+|\d{1,4}[.)]\s+|[•▪●◦‣∙·‒–—*-]\s+)/u,'');
   if(format==='text')return plain;
   if(format==='heading')return '# '+(plain||'');
   if(!plain&&start!==end)return '';
   return (format==='number'?++number+'. ':'- ')+plain;
  }).join('\n');
  field.setRangeText(text,first,limit,start===end?'end':'select');
 }
 for(const button of form.querySelectorAll('[data-recipe-format]')){
  button.addEventListener('pointerdown',event=>event.preventDefault());
  button.onclick=()=>{
   const field=button.dataset.recipeField==='ingredients'?ingredients:steps;
   const format=button.dataset.recipeFormat;
   const mark={bold:'**',italic:'*',underline:'++'}[format];
   field.focus();
   if(mark){
    const start=field.selectionStart,end=field.selectionEnd,text=field.value.slice(start,end);
    if(text.includes('\n')){
     const formatted=text.split('\n').map(line=>{
      const prefix=/^(?:#{1,6}\s+|\d{1,4}[.)]\s+|[•▪●◦‣∙·‒–—*-]\s+)/u.exec(line)?.[0]||'';
      const content=line.slice(prefix.length).trim();
      return content?prefix+mark+content+mark:line;
     }).join('\n');
     field.setRangeText(formatted,start,end,'select');
    }else{
     field.setRangeText(mark+text+mark,start,end,'end');
     field.setSelectionRange(start+mark.length,end+mark.length);
    }
   }else lineFormat(field,format);
   field.dispatchEvent(new Event('input',{bubbles:true}));
  };
 }
 steps.addEventListener('paste',event=>{
  const markup=event.clipboardData?.getData('text/html');
  if(!markup)return;
  const text=clipboardPreparation(form.ownerDocument,markup);
  if(!text)return;
  event.preventDefault();
  steps.setRangeText(text,steps.selectionStart,steps.selectionEnd,'end');
  steps.dispatchEvent(new Event('input',{bubbles:true}));
 });
}
const api={preparation,readIngredients,writeIngredients,bind};
root.BazarRecipeWriting=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
