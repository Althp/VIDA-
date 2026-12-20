// Only the isolated lab imports this module. The user must provide a distinct
// Google Web OAuth client configured for this test origin; tokens stay in memory.
import {createDriveV5Transport} from '../www/js/drive-v5.mjs';
const api='https://www.googleapis.com/drive/v3/files';
const marker='vida-v5-homologacao-1';
const prefix='VIDA+ HOMOLOGACAO V5 - ';
const productionClient='689707352597-sghfbvmq5gdts91fjbkfnllm6sk362lk.apps.googleusercontent.com';
const scope='https://www.googleapis.com/auth/drive.file';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
export function createHomologationDrive({fetcher=globalThis.fetch,token,expiresAt,now=Date.now,cryptoProvider=globalThis.crypto}){
  const valid=()=>typeof token==='string'&&token.length>0&&expiresAt>now()+5000;
  const guardedFetch=(url,options)=>{need(valid(),'Autorização de homologação expirada; autorize novamente');return fetcher(url,{...options,signal:AbortSignal.timeout(30000)})};
  const authorized=async(url,options={})=>{
    need(valid(),'Autorização de homologação expirada; autorize novamente');
    const r=await guardedFetch(url,{...options,headers:{...options.headers,Authorization:'Bearer '+token}});
    need(r.ok,'Drive de homologação: HTTP '+r.status);return r;
  };
  const verify=async id=>{
    need(/^[A-Za-z0-9_-]{1,80}$/.test(id),'ID de pasta inválido');
    const info=await authorized(api+'/'+encodeURIComponent(id)+'?fields=id,name,mimeType,trashed,appProperties').then(r=>r.json());
    need(info.id===id&&info.name?.startsWith(prefix)&&info.mimeType==='application/vnd.google-apps.folder'&&info.trashed===false&&info.appProperties?.vidaEnvironment===marker,'Pasta não reconhecida como homologação: nenhuma gravação');
    return id;
  };
  async function createFolder(){
    const suffix=cryptoProvider.randomUUID();
    const info=await authorized(api+'?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:prefix+suffix,mimeType:'application/vnd.google-apps.folder',appProperties:{vidaEnvironment:marker}})}).then(r=>r.json());
    return verify(info.id);
  }
  function transport(folderId,device){
    const base=createDriveV5Transport({fetcher:guardedFetch,token,folderId,device,cryptoProvider});
    return {
      async observe(){await verify(folderId);return base.observe()},
      async observeLegacy(){await verify(folderId);return base.observeLegacy()},
      async publish(raw,parent,observed){await verify(folderId);return base.publish(raw,parent,observed)},
      async retention(){await verify(folderId);return base.retention()},
      async exportCheckpoint(){await verify(folderId);return base.exportCheckpoint()}
    };
  }
  return {valid,createFolder,verify,transport};
}

export async function requestLabToken(clientId,google=globalThis.google){
  need(/^[A-Za-z0-9_.-]+\.apps\.googleusercontent\.com$/.test(clientId),'Client ID web de teste inválido');
  need(clientId!==productionClient,'O Client ID de produção não é permitido na homologação');
  need(google?.accounts?.oauth2?.initTokenClient,'Google Identity Services indisponível');
  return new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope,
      callback:r=>{
        if(r.error||!r.access_token||!Number.isFinite(Number(r.expires_in))||Number(r.expires_in)<=5||!String(r.scope||'').split(/\s+/).includes(scope)){
          reject(Error('Autorização de teste negada ou inválida'));return;
        }
        resolve({token:r.access_token,expiresAt:Date.now()+Number(r.expires_in)*1000});
      },error_callback:()=>reject(Error('Autorização cancelada ou indisponível'))});
    client.requestAccessToken({prompt:'consent'});
  });
}
