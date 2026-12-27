(function(){
  const originalRender=render;
  let controller, loading, stylesheet;
  function showMusic(){
    const main=document.querySelector('#main');
    if(controller){controller.mount(main);return;}
    if(!stylesheet){
      stylesheet=document.createElement('link');
      stylesheet.rel='stylesheet';
      stylesheet.href='music/music.css?v=1';
      document.head.append(stylesheet);
    }
    main.textContent='Ouverture de la discothèque…';
    loading??=Promise.all([import('./music/page.mjs?v=5'),import('./music/cloud.mjs?v=3')])
      .then(([{createMusic},{connectPhilD}])=>{
        const {service}=window.__BAZAR_MUSIC_PREVIEW__
          ?{service:window.__BAZAR_MUSIC_PREVIEW__}
          :connectPhilD(window.BazarCloud.client);
        controller=createMusic(service);
        if(page==='Musique')controller.mount(main);
      })
      .catch(()=>{loading=null;if(page==='Musique')main.textContent='La discothèque est indisponible. Réessaie en rouvrant l’onglet.';});
  }
  function installButton(){
    const music=page==='Musique';
    const profiles=document.querySelector('#familyProfiles');
    if(profiles){
      let nav=profiles.querySelector('#musicNav');
      if(!nav){
        nav=document.createElement('nav');
        nav.id='musicNav';
        nav.setAttribute('aria-label','Musique');
        const button=document.createElement('button');
        button.id='musicNavigation';
        button.type='button';
        button.textContent='♫ Musique';
        button.addEventListener('click',()=>{page='Musique';render();});
        nav.append(button);
      }
      const avatar=profiles.querySelector('[data-user-profile="GG"]')||profiles.firstElementChild;
      if(avatar!==nav&&(nav.parentNode!==profiles||nav.nextElementSibling!==avatar))profiles.insertBefore(nav,avatar);
      const button=nav.firstElementChild;
      button.classList.toggle('active',music);
      if(music)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
    }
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
  installButton();
})();
