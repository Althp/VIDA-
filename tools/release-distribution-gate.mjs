// Deployment gate, not a mechanism for approving a release. The versioned
// policy may only be changed after the owner has separately approved release.
import {readFileSync,appendFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export function evaluateDistribution({policy,version,ref,dbVersion,activeSchema,activationEnabled}={}){
  // Physical checks remain pending. The owner's explicit exception is limited
  // to this exact stable V4 release, never inherited by future versions or V5.
  const standard=policy?.status==='approved-v4'&&policy.physicalChecksConfirmed===true;
  const exception=['1.10.5','1.10.7','1.10.8','1.10.9','1.10.10','1.10.11','1.10.12','1.10.13','1.10.14','1.10.15'].includes(version)&&policy?.status==='approved-v4-pending-physical'&&
    policy.physicalChecksConfirmed===false&&policy.physicalExceptionAccepted===true&&
    policy.physicalExceptionVersion===version;
  const allowed=typeof version==='string'&&/^\d+\.\d+\.\d+$/.test(version)&&
    policy?.version===version&&(standard||exception)&&
    policy.activeSchema===4&&policy.activationEnabled===false&&
    policy.distributionAuthorized===true&&
    typeof policy.approvalReference==='string'&&policy.approvalReference.trim().length>0&&
    ref==='refs/heads/main'&&dbVersion===4&&activeSchema===4&&activationEnabled===false;
  return {allowed,reason:allowed?(exception?`Distribuição V4 ${version} autorizada pelo proprietário; verificações físicas permanecem pendentes`:'Política V4 explicitamente aprovada'):'Distribuição bloqueada: branch, versão, aprovação, evidências ou schema incompatíveis'};
}

export function readReleaseGate(root,ref){
  const read=p=>readFileSync(resolve(root,p),'utf8');
  try{
    const policy=JSON.parse(read('release-policy.json')),pkg=JSON.parse(read('package.json')),lock=JSON.parse(read('package-lock.json'));
    const core=read('www/js/core.js'),schema=read('www/js/schema-v5.mjs'),sw=read('www/sw.js');
    const version=pkg.version;
    if(lock.version!==version||lock.packages?.['']?.version!==version||
       !core.includes("const APP_VERSION = '"+version+"';")||!sw.includes("const CACHE = 'vidaplus-"+version+"';"))
      return {allowed:false,reason:'Identificadores de versão inconsistentes'};
    return evaluateDistribution({policy,version,ref,
      dbVersion:Number(core.match(/^const DB_VERSION = (\d+);$/m)?.[1]),
      activeSchema:Number(schema.match(/^export const ACTIVE_SCHEMA = (\d+);$/m)?.[1]),
      activationEnabled:schema.match(/^export const V5_ACTIVATION_ENABLED = (false|true);$/m)?.[1]==='false'?false:true});
  }catch{return {allowed:false,reason:'Política ou código indisponível; falha fechada'};}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const result=readReleaseGate(fileURLToPath(new URL('../',import.meta.url)),process.env.GITHUB_REF);
  console.log(result.reason);
  if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'distribution_allowed='+String(result.allowed)+'\n');
}
