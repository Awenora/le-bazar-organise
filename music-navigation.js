(function(){
  const originalRender=render;
  let controller, loading, stylesheet, observedProfiles;
  const desktop=window.matchMedia('(min-width:951px)');
  const profileSize=new ResizeObserver(()=>positionButton());
  function loadMusic(){
    if(controller)return Promise.resolve(controller);
    if(!stylesheet){
      stylesheet=document.createElement('link');
      stylesheet.rel='stylesheet';
      stylesheet.href='music/music.css?v=22';
      document.head.append(stylesheet);
    }
    loading??=Promise.all([import('./music/page.mjs?v=25'),import('./music/cloud.mjs?v=5')])
      .then(([{createMusic},{connectPhilD}])=>{
        const {service}=window.__BAZAR_MUSIC_PREVIEW__
          ?{service:window.__BAZAR_MUSIC_PREVIEW__}
          :connectPhilD(window.BazarCloud.client);
        controller=createMusic(service);
        return controller;
      })
      .catch(error=>{loading=null;throw error;});
    return loading;
  }
  function showMusic(){
    const main=document.querySelector('#main');
    if(controller){controller.mount(main);return;}
    main.textContent='Ouverture de la discothèque…';
    void loadMusic().then(view=>{if(page==='Musique')view.mount(main);})
      .catch(()=>{if(page==='Musique')main.textContent='La discothèque est indisponible. Réessaie en rouvrant l’onglet.';});
  }
  function positionButton(){
    const settings=document.querySelector('#settings');
    if(!desktop.matches||!nav.isConnected||!settings)return;
    const rect=settings.getBoundingClientRect(),avatars=document.querySelector('#familyProfiles');
    const left=Math.max(0,...[...avatars.querySelectorAll('[data-user-profile]')]
      .filter(profile=>profile.getClientRects().length).map(profile=>profile.getBoundingClientRect().right));
    button.style.width=rect.width+'px';
    button.style.height=rect.height+'px';
    const style=getComputedStyle(settings);
    for(const property of ['backgroundColor','border','borderRadius','boxShadow','color']){
      nav.style.setProperty('--music-shortcut-'+property,style[property]);
    }
    const before=rect.left-left-7>=rect.width;
    nav.style.left=(before?rect.left-7:rect.right)+'px';
    nav.style.top=(before?rect.top+rect.height/2:rect.bottom+3)+'px';
    nav.classList.toggle('music-nav-stacked',!before);
  }
  const nav=document.createElement('nav'),button=document.createElement('button');
  nav.id='musicShortcut';
  nav.setAttribute('aria-label','Musique');
  button.id='musicNavigation';
  button.type='button';
  button.setAttribute('aria-label','Musique');
  button.title='Musique';
  button.innerHTML='<span class="music-nav-icon" aria-hidden="true">♫</span><span class="music-nav-label">Musique</span>';
  button.addEventListener('click',()=>{page='Musique';render();});
  function installButton(){
    const music=page==='Musique';
    button.classList.toggle('active',music);
    if(music)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    button.classList.toggle('settings-button',desktop.matches);
    if(!desktop.matches){
      button.style.removeProperty('width');
      button.style.removeProperty('height');
      button.dataset.page='Musique';
      const tabs=document.querySelector('#globalNav'),budget=tabs?.querySelector('[data-page="Budget"]');
      if(!tabs)return;
      if(budget&&budget.nextElementSibling!==button)budget.after(button);
      else if(button.parentNode!==tabs)tabs.append(button);
      nav.remove();
      profileSize.disconnect();observedProfiles=null;
      return;
    }
    delete button.dataset.page;
    const profiles=document.querySelector('#familyProfiles'),settings=document.querySelector('#settings');
    if(!profiles||!settings)return;
    if(settings.previousElementSibling!==nav)settings.before(nav);
    if(button.parentNode!==nav)nav.append(button);
    if(observedProfiles!==profiles){
      profileSize.disconnect();profileSize.observe(profiles);profileSize.observe(settings);observedProfiles=profiles;
    }
    positionButton();
  }
  render=function(...args){
    controller?.beforeRender();
    const result=originalRender.apply(this,args);
    installButton();
    if(page==='Musique')showMusic();else controller?.leave();
    return result;
  };
  window.BazarCloud.client.auth.onAuthStateChange?.(event=>{
    if(event==='SIGNED_OUT')controller?.signOut();
    if(event==='SIGNED_IN')controller?.signIn();
  });
  const settings=document.querySelector('#settings'),openSettings=settings.onclick;
  settings.onclick=function(...args){
    openSettings?.apply(this,args);
    const dialog=document.querySelector('#dialog');
    if(!dialog?.open)return;
    const archives=document.createElement('button'),panel=document.createElement('section');
    archives.type='button';archives.textContent='Musique · Créations supprimées';
    archives.setAttribute('aria-expanded','false');
    panel.hidden=true;panel.setAttribute('aria-label','Créations supprimées');
    archives.onclick=async()=>{
      panel.hidden=!panel.hidden;
      archives.setAttribute('aria-expanded',String(!panel.hidden));
      if(panel.hidden)return;
      panel.textContent='Chargement…';
      try{await (await loadMusic()).mountRemoved(panel);}
      catch(error){panel.textContent=error.message||'La discothèque est indisponible.';}
    };
    dialog.append(archives,panel);
  };
  desktop.addEventListener('change',installButton);
  window.addEventListener('resize',positionButton);
  installButton();
})();
