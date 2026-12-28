(function(){
  const originalRender=render;
  let controller, loading, stylesheet, observedProfiles;
  const desktop=window.matchMedia('(min-width:951px)');
  const profileSize=new ResizeObserver(()=>positionButton());
  function showMusic(){
    const main=document.querySelector('#main');
    if(controller){controller.mount(main);return;}
    if(!stylesheet){
      stylesheet=document.createElement('link');
      stylesheet.rel='stylesheet';
      stylesheet.href='music/music.css?v=11';
      document.head.append(stylesheet);
    }
    main.textContent='Ouverture de la discothèque…';
    loading??=Promise.all([import('./music/page.mjs?v=13'),import('./music/cloud.mjs?v=4')])
      .then(([{createMusic},{connectPhilD}])=>{
        const {service}=window.__BAZAR_MUSIC_PREVIEW__
          ?{service:window.__BAZAR_MUSIC_PREVIEW__}
          :connectPhilD(window.BazarCloud.client);
        controller=createMusic(service);
        if(page==='Musique')controller.mount(main);
      })
      .catch(()=>{loading=null;if(page==='Musique')main.textContent='La discothèque est indisponible. Réessaie en rouvrant l’onglet.';});
  }
  function positionButton(){
    const nav=document.querySelector('#musicNav'),avatar=nav?.nextElementSibling;
    if(!avatar)return;
    const rect=avatar.getBoundingClientRect();
    const previous=nav.previousElementSibling;
    const left=previous?.getBoundingClientRect().right??0;
    const available=rect.left-left-6;
    nav.classList.remove('music-nav-compact');
    if(nav.offsetWidth>available)nav.classList.add('music-nav-compact');
    const before=nav.offsetWidth<=available;
    nav.style.left=(before?rect.left-6:rect.left)+'px';
    const mainTab=desktop.matches&&before&&document.querySelector('#globalNav > button[data-page="À table !"]');
    const baseline=mainTab?.offsetHeight?mainTab.getBoundingClientRect().bottom:null;
    nav.style.top=(baseline??(before?rect.top+rect.height/2:rect.bottom+1))+'px';
    nav.classList.toggle('music-nav-aligned',baseline!==null);
    nav.classList.toggle('music-nav-stacked',!before);
  }
  const nav=document.createElement('nav'),button=document.createElement('button');
  nav.id='musicNav';
  nav.setAttribute('aria-label','Musique');
  button.id='musicNavigation';
  button.type='button';
  button.setAttribute('aria-label','Musique');
  button.innerHTML='<span class="music-nav-icon" aria-hidden="true">♫</span><span class="music-nav-label">Musique</span>';
  button.addEventListener('click',()=>{page='Musique';render();});
  function installButton(){
    const music=page==='Musique';
    button.classList.toggle('active',music);
    if(music)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    if(!desktop.matches){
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
    const profiles=document.querySelector('#familyProfiles');
    if(!profiles)return;
    const avatar=profiles.querySelector('[data-user-profile="GG"]')||[...profiles.children].find(el=>el!==nav);
    if(nav.parentNode!==profiles||nav.nextElementSibling!==(avatar||null))profiles.insertBefore(nav,avatar||null);
    if(button.parentNode!==nav)nav.append(button);
    if(observedProfiles!==profiles){
      profileSize.disconnect();profileSize.observe(profiles);observedProfiles=profiles;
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
  desktop.addEventListener('change',installButton);
  window.addEventListener('resize',positionButton);
  installButton();
})();
