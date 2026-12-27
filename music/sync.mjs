export function libraryMonitor({version,refresh,isRelevant,interval=8000,onError=()=>{}}){
  let current,active=false,timer,request,epoch=0;
  async function check(){
    if(!active||!isRelevant())return;
    if(request)return request;
    const generation=epoch;
    request=(async()=>{
      try{
        const next=await version();
        if(generation!==epoch||!active||next===current)return;
        // Only accept the revision after a complete fetch of the visible catalogue.
        await refresh(next);
      }catch(error){if(generation===epoch&&active)onError(error);}
    })().finally(()=>{request=null;});
    return request;
  }
  return {
    accept(value){current=value;},
    start(){
      if(active)return;
      active=true;timer=setInterval(()=>void check(),interval);
    },
    stop(){active=false;epoch++;clearInterval(timer);current=undefined;},
    check
  };
}
