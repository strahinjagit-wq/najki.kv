(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  // Sačuvaj postojeće ID-jeve zbog omiljenih, a za nove artikle napravi stabilan ID ako nije upisan.
  const rawProducts=Array.isArray(window.NAJKI_PRODUCTS)?window.NAJKI_PRODUCTS:[];
  const reservedIds=new Set(rawProducts.filter(p=>p.id!=null&&String(p.id).trim()).map(p=>String(p.id)));
  const assignedIds=new Set();
  function autoId(p){
    const key=[p.category,p.code,p.image,p.title,p.model].map(v=>String(v??'')).join('|');
    let hash=2166136261;
    for(let i=0;i<key.length;i++){hash^=key.charCodeAt(i);hash=Math.imul(hash,16777619);}
    const base='nk-auto-'+(hash>>>0).toString(36);
    let id=base,n=2;
    while(reservedIds.has(id)||assignedIds.has(id))id=base+'-'+n++;
    return id;
  }
  function shoeType(p){
    if(String(p.category??'').trim().toLowerCase()!=='patike')return '';
    const explicit=String(p.shoeType??'').trim().toLowerCase();
    if(explicit==='running')return 'Running';
    if(explicit==='lifestyle')return 'Lifestyle';
    return /\bvomero\s*18\s*gtx\b/i.test(String(p.title??'')+' '+String(p.model??''))?'Running':'Lifestyle';
  }
  // Novi artikli se dodaju na kraj products.js, pa se u katalogu prikazuju obrnutim redosledom.
  const products=rawProducts.map(p=>{
    const existing=p.id==null?'':String(p.id).trim();
    const id=existing&&!assignedIds.has(existing)?existing:autoId(p);
    assignedIds.add(id);
    return {...p,id,shoeType:shoeType(p)};
  }).reverse();
  const collator = new Intl.Collator('sr-Latn', {sensitivity:'base', numeric:true});
  const normalize = value => String(value || '').toLocaleLowerCase('sr-Latn').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'dj');
  const searchTerms = products.map(p => ({p, text:normalize([p.title,p.model,p.code,p.brand,p.category,p.shoeType].join(' '))}));
  const counts = new Map();
  products.forEach(p => counts.set(p.category,(counts.get(p.category)||0)+1));
  const categoryOrder = ['Patike','Papuče','Majice','Duksevi','Trenerke','Kompleti','Jakne','Prsluci','Šorcevi','Farmerice','Aksesoari'];
  const categories = [...counts.keys()].sort((a,b) => (categoryOrder.indexOf(a) < 0 ? 999 : categoryOrder.indexOf(a)) - (categoryOrder.indexOf(b) < 0 ? 999 : categoryOrder.indexOf(b)) || collator.compare(a,b));
  let saved = new Set();
  try { const stored = JSON.parse(localStorage.getItem('najki-saved') || '[]'); if(Array.isArray(stored)) saved=new Set(stored.filter(id=>products.some(p=>p.id===id))); } catch {}
  let catalogView = 'pages';
  try { if(localStorage.getItem('najki-catalog-view')==='all') catalogView='all'; } catch {}
  const state = {category:'',brand:'',shoeType:'',search:'',sort:'default',savedOnly:false,page:1,view:catalogView};
  const pageSize = 18;
  let currentProduct = null, opener = null;
  function node(tag,cls,value){
    const n=document.createElement(tag); if(cls)n.className=cls; if(value!==undefined)n.textContent=value; return n;
  }
  function persist(){try{localStorage.setItem('najki-saved',JSON.stringify([...saved]));}catch{}}
  function updateSaved(){
    $('savedCount').textContent=saved.size;
    $('savedNav').setAttribute('aria-pressed',String(state.savedOnly));
    $('savedFilter').checked=state.savedOnly;
  }
  function toggleSaved(id){
    saved.has(id)? saved.delete(id):saved.add(id); persist(); updateSaved();
    if(state.savedOnly) render();
    else document.querySelectorAll('.save-btn').forEach(b=>{if(b.dataset.id===id)updateSaveButton(b,id)});
    if(currentProduct?.id===id) updateDialogSave();
  }
  function updateSaveButton(b,id){
    const active=saved.has(id); b.setAttribute('aria-pressed',String(active)); b.textContent=active?'♥':'♡'; b.setAttribute('aria-label',active?'Ukloni iz sačuvanih':'Sačuvaj proizvod');
  }
  function updateDialogSave(){
    const active=saved.has(currentProduct?.id); $('dialogSave').setAttribute('aria-pressed',String(active)); $('dialogSave').textContent=active?'♥ Sačuvano':'♡ Sačuvaj proizvod';
  }
  function fallback(){
    const f=node('div','media-fallback'); const mark=node('span','placeholder-mark'); mark.setAttribute('aria-hidden','true'); f.append(mark,node('span','','Fotografija nije dostupna')); return f;
  }
  function visual(p,lazy=true){
    if(!p.image || !/^img\/[\w\p{L} .()/-]+\.(png|jpe?g|webp|avif|gif)$/iu.test(p.image) || p.image.split('/').includes('..')) return fallback();
    const img=node('img','product-image'); img.alt=p.title; img.decoding='async'; if(lazy)img.loading='lazy';
    img.addEventListener('error',()=>{if(img.isConnected)img.replaceWith(fallback());},{once:true}); img.src=p.image;
    return img;
  }
  function priceValue(value){
    const source=String(value??'').trim();
    if(!source)return null;
    const currency=/\b(?:RSD|DIN)\b/i.test(source)?'RSD':/(?:€|\bEUR\b)/i.test(source)?'EUR':null;
    let raw=source.replace(/\b(?:RSD|DIN|EUR)\b\.?|€/gi,'').replace(/\s/g,'');
    if(!/^\d+(?:[.,]\d+)*$/.test(raw))return null;
    const lastDot=raw.lastIndexOf('.'),lastComma=raw.lastIndexOf(',');
    if(lastDot>=0&&lastComma>=0){
      const decimal=lastDot>lastComma?'.':',';
      const group=decimal==='.'?',':'.';
      raw=raw.split(group).join('').replace(decimal,'.');
    }else if(lastDot>=0||lastComma>=0){
      const separator=lastDot>=0?'.':',';
      const parts=raw.split(separator);
      if(parts.length>2||parts[1].length===3)raw=parts.join('');
      else raw=parts.join('.');
    }
    const amount=Number(raw);
    return Number.isFinite(amount)&&amount>=0?{amount,currency}:null;
  }
  function priceDisplay(p){
    const display=node('div','price-display');
    if(!p.price)return display;
    const own=priceValue(p.price),shop=priceValue(p.shopPrice);
    const comparable=own&&shop&&own.currency&&shop.currency===own.currency&&shop.amount>own.amount;
    if(comparable){
      const reference=node('div','shop-price');
      reference.append(node('span','','Shop cena:'),node('del','',p.shopPrice));
      display.append(reference);
    }
    const row=node('div','price-row');
    row.append(node('strong','product-price',p.price));
    if(comparable){
      const exact=(shop.amount-own.amount)/shop.amount*100;
      const badge=node('span','price-discount','-'+Math.round(exact)+'%');
      badge.title=exact.toLocaleString('sr-Latn-RS',{maximumFractionDigits:2})+'% niže u odnosu na unetu shop cenu';
      badge.setAttribute('aria-label',badge.title);
      row.append(badge);
    }
    display.append(row);
    return display;
  }
  function card(p,index){
    const article=node('article','product-card'); article.style.setProperty('--delay',Math.min(index,8)*13+'ms');
    const imageButton=node('button','image-button'); imageButton.type='button'; imageButton.setAttribute('aria-label','Pogledaj '+p.title); imageButton.append(visual(p)); imageButton.addEventListener('click',()=>openDialog(p,imageButton));
    const save=node('button','save-btn'); save.type='button'; save.dataset.id=p.id; updateSaveButton(save,p.id); save.addEventListener('click',()=>toggleSaved(p.id));
    const copy=node('div','product-copy');
    const title=node('h3','product-name',p.title); title.title=p.title;
    const code=node('p','product-code',p.code?'Šifra: '+p.code:p.category);
    const bottom=node('div','card-bottom');
    if(p.price)bottom.append(priceDisplay(p));
    const detail=node('button','detail-btn'); detail.type='button'; detail.append(document.createTextNode('Detalji '),node('span','','↗')); detail.setAttribute('aria-label','Detalji: '+p.title); detail.addEventListener('click',()=>openDialog(p,detail)); bottom.append(detail);
    copy.append(node('p','product-brand',p.shoeType?p.brand+' · '+p.shoeType:p.brand),title,code,bottom); article.append(imageButton,save,copy); return article;
  }
  function renderCategories(){
    const list=$('categories');
    list.replaceChildren();
    [['','Sve',products.length],...categories.map(c=>[c,c,counts.get(c)])].forEach(([value,label,count])=>{
      const b=node('button','filter-option'+(state.category===value?' active':'')); b.type='button'; b.dataset.category=value; b.setAttribute('aria-pressed',String(state.category===value)); b.append(node('span','',label),node('span','',count));
      b.addEventListener('click',()=>{if(state.category!==value){state.shoeType='';$('shoeTypeFilter').value=''}state.category=value;state.page=1;render();if(value!=='Patike'&&matchMedia('(max-width:730px)').matches)setFilters(false)}); list.append(b);
    });
  }
  function setFilters(open){$('filters').classList.toggle('open',open);$('filterToggle').setAttribute('aria-expanded',String(open));}
  function refreshCategoryState(){document.querySelectorAll('.filter-option').forEach(b=>{const active=b.dataset.category===state.category;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});}
  function getFiltered(){
    const terms=normalize(state.search).trim().split(/\s+/).filter(Boolean);
    let rows=searchTerms.filter(({p,text})=>(!state.category||p.category===state.category)&&(!state.brand||p.brand===state.brand)&&(!state.shoeType||state.category!=='Patike'||p.shoeType===state.shoeType)&&(!state.savedOnly||saved.has(p.id))&&terms.every(t=>text.includes(t))).map(x=>x.p);
    if(state.sort==='az'||state.sort==='za')rows.sort((a,b)=>collator.compare(a.title,b.title)*(state.sort==='az'?1:-1));
    return rows;
  }
  function pagination(total){
    const nav=$('pagination');nav.replaceChildren();
    nav.hidden=state.view==='all'||total<=1;
    if(nav.hidden)return;
    function btn(label,page,disabled=false,current=false){
      const b=node('button','page-btn',label);b.type='button';b.disabled=disabled;if(current)b.setAttribute('aria-current','page');b.setAttribute('aria-label',label==='‹'?'Prethodna stranica':label==='›'?'Sledeća stranica':'Stranica '+page);
      b.addEventListener('click',()=>{state.page=page;render();$('catalog').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})});nav.append(b);
    }
    btn('‹',state.page-1,state.page===1);
    const pages=[...new Set([1,total,...Array.from({length:5},(_,i)=>state.page+i-2).filter(p=>p>0&&p<=total)])].sort((a,b)=>a-b);
    let last=0; for(const p of pages){if(p-last>1)nav.append(node('span','page-ellipsis','…'));btn(String(p),p,false,p===state.page);last=p;}
    btn('›',state.page+1,state.page===total);
  }
  function updateViewButtons(){
    $('viewPages').setAttribute('aria-pressed',String(state.view==='pages'));
    $('viewAll').setAttribute('aria-pressed',String(state.view==='all'));
  }
  function setView(next){
    if(next===state.view)return;
    state.view=next;state.page=1;
    try{localStorage.setItem('najki-catalog-view',next)}catch{}
    render();
  }
  function render(){
    const rows=getFiltered(); const total=Math.max(1,Math.ceil(rows.length/pageSize));
    const showAll=state.view==='all';
    state.page=showAll?1:Math.min(total,Math.max(1,state.page));
    const start=showAll?0:(state.page-1)*pageSize;
    const visible=showAll?rows:rows.slice(start,start+pageSize);
    $('productGrid').replaceChildren(...visible.map(card));
    $('emptyState').hidden=rows.length>0; $('productGrid').hidden=rows.length===0;
    $('catalogTitle').textContent=state.savedOnly?'Sačuvani proizvodi':state.category||'Svi proizvodi';
    const totalText=rows.length+' proizvoda';
    $('resultText').textContent=showAll||!rows.length?totalText:totalText+' · '+(start+1)+'–'+Math.min(start+pageSize,rows.length);
    $('shoeTypeFilterGroup').hidden=state.category!=='Patike';
    $('shoeTypeFilter').value=state.shoeType;
    refreshCategoryState();updateSaved();updateViewButtons();pagination(total);
  }
  function reset(){
    Object.assign(state,{category:'',brand:'',shoeType:'',search:'',sort:'default',savedOnly:false,page:1});
    $('search').value='';$('brandFilter').value='';$('shoeTypeFilter').value='';$('sort').value='default';setFilters(false);render();
  }
  function openDialog(p,trigger){
    currentProduct=p;opener=trigger; $('dialogVisual').replaceChildren(visual(p,false));
    $('dialogBrand').textContent=p.shoeType?p.brand+' · '+p.shoeType:p.brand;$('dialogTitle').textContent=p.title;$('dialogModel').textContent=p.model&&p.model!==p.title?p.model:'';$('dialogModel').hidden=!$('dialogModel').textContent;
    $('dialogPrice').replaceChildren(priceDisplay(p));$('dialogPrice').hidden=!p.price;$('dialogCategory').textContent=p.category;$('dialogCode').textContent=p.code||'—';updateDialogSave();
    $('productDialog').showModal();document.body.classList.add('dialog-open');$('dialogClose').focus();
  }
  $('dialogClose').addEventListener('click',()=>$('productDialog').close());
  $('productDialog').addEventListener('click',e=>{if(e.target===$('productDialog'))$('productDialog').close()});
  $('productDialog').addEventListener('close',()=>{document.body.classList.remove('dialog-open');currentProduct=null;if(opener?.isConnected)opener.focus();opener=null;});
  $('dialogSave').addEventListener('click',()=>{if(currentProduct)toggleSaved(currentProduct.id)});
  renderCategories();
  [...new Set(products.map(p=>p.brand))].sort(collator.compare).forEach(brand=>{const o=node('option','',brand);o.value=brand;$('brandFilter').append(o)});
  $('search').addEventListener('input',e=>{state.search=e.target.value;state.page=1;render()});
  $('brandFilter').addEventListener('change',e=>{state.brand=e.target.value;state.page=1;render()});
  $('shoeTypeFilter').addEventListener('change',e=>{state.shoeType=e.target.value;state.page=1;render();if(matchMedia('(max-width:730px)').matches)setFilters(false)});
  $('sort').addEventListener('change',e=>{state.sort=e.target.value;state.page=1;render()});
  $('viewPages').addEventListener('click',()=>setView('pages'));
  $('viewAll').addEventListener('click',()=>setView('all'));
  $('savedFilter').addEventListener('change',e=>{state.savedOnly=e.target.checked;state.page=1;render()});
  $('savedNav').addEventListener('click',()=>{state.savedOnly=!state.savedOnly;state.page=1;if(state.savedOnly){state.category='';state.brand='';state.shoeType='';state.search='';$('search').value='';$('brandFilter').value='';$('shoeTypeFilter').value=''}render();$('catalog').scrollIntoView()});
  $('resetFilters').addEventListener('click',reset);$('emptyReset').addEventListener('click',reset);
  $('filterToggle').addEventListener('click',()=>setFilters($('filterToggle').getAttribute('aria-expanded')!=='true'));
  let themeBusy=false;
  function updateThemeLabel(){const light=document.documentElement.dataset.theme==='light';$('themeToggle').setAttribute('aria-label',light?'Uključi tamnu temu':'Uključi svetlu temu');$('themeToggle').setAttribute('aria-pressed',String(light));document.querySelector('meta[name="theme-color"]').content=light?'#f4f4f2':'#111214'}
  const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  $('themeToggle').addEventListener('click',async()=>{
    if(themeBusy)return;themeBusy=true;
    const next=document.documentElement.dataset.theme==='light'?'dark':'light';
    const change=()=>{
      document.documentElement.dataset.theme=next;
      try{localStorage.setItem('najki-theme',next)}catch{}
      updateThemeLabel();
    };
    let veil=null, fadeIn=null, fadeOut=null, changed=false;
    const applyOnce=()=>{if(!changed){change();changed=true;}};
    try{
      if(matchMedia('(prefers-reduced-motion: reduce)').matches||typeof Element.prototype.animate!=='function'){
        applyOnce();return;
      }
      // A single composited opacity layer, not a snapshot of the entire catalog.
      veil=node('div','theme-transition-veil '+(next==='light'?'theme-veil-light':'theme-veil-dark'));
      veil.setAttribute('aria-hidden','true');
      document.body.append(veil);
      fadeIn=veil.animate([{opacity:0},{opacity:1}],{
        duration:125,easing:'cubic-bezier(.35,0,.2,1)',fill:'forwards'
      });
      await fadeIn.finished;
      applyOnce();
      // Repaint the new theme once while the veil is opaque.
      await nextPaint();
      fadeOut=veil.animate([{opacity:1},{opacity:0}],{
        duration:230,easing:'cubic-bezier(.16,1,.3,1)',fill:'forwards'
      });
      await fadeOut.finished;
    }catch{
      applyOnce();
    }finally{
      if(fadeIn)fadeIn.cancel();
      if(fadeOut)fadeOut.cancel();
      if(veil)veil.remove();
      themeBusy=false;
    }
  });
  updateThemeLabel();render();
})();
