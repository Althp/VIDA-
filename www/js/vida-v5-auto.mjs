// Foreground-only sync scheduler. The caller owns the opt-in and in-memory
// OAuth token. Never prompts, never schedules background work, never resolves
// quarantine automatically.
export function createV5AutoSync({routes,eligible,report=()=>{},interval=60000,
  schedule=setInterval,cancel=clearInterval}){
  if(!Number.isSafeInteger(interval)||interval<60000)throw Error('Intervalo mínimo: 60 segundos');
  let timer=null,busy=false,blocked=false;
  async function tick(){
    if(timer===null||busy||blocked||eligible()!==true)return {status:'skipped'};
    busy=true;
    try{
      const result=await routes.syncAutomatic(true);
      if(result.status!=='synced')blocked=true;
      report(result);return result;
    }catch(error){
      // Fail closed on any uncertain operation; owner must review and retry
      // manually (including expired token, lost response and storage failure).
      blocked=true;const result={status:'paused',message:error.message};report(result);return result;
    }finally{busy=false}
  }
  return {
    start(){if(timer===null)timer=schedule(()=>void tick(),interval)},
    stop(){if(timer!==null)cancel(timer);timer=null},
    tick,
    pause(){blocked=true},
    resumeAfterReview(){if(busy)throw Error('Sincronização em andamento');blocked=false},
    state:()=>({enabled:timer!==null,busy,blocked})
  };
}
