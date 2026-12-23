// Preparação privada do piloto. Não acessa Drive, localStorage, rede ou produção.
// O observador deve listar TODAS as réplicas legadas em cada leitura;
// igualdade de checkpoint detecta mudanças, mas não congela escritores remotos.
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,canonical,digest,readSchema,inventory,validatePersistedLegacy,prepareMigration,prepareRollback,auditFinancialSnapshot} from './schema-v5.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const id=x=>typeof x==='string'&&x.length>0&&x.length<=256;
const same=(a,b)=>canonical(a)===canonical(b);
const clone=x=>JSON.parse(JSON.stringify(x));
const LIMIT=32*1024*1024;
const byteLength=s=>new TextEncoder().encode(s).length;
async function sourceRefs(sources,cryptoProvider){
  need(Array.isArray(sources)&&sources.length>0&&sources.length<=500,'Inventário de réplicas ausente ou excessivo');
  const ids=new Set(),refs=[];let bytes=0;
  for(const s of sources){
    need(id(s.fileId)&&!ids.has(s.fileId)&&typeof s.raw==='string','Réplica ilegível ou repetida');ids.add(s.fileId);
    const n=byteLength(s.raw);bytes+=n;need(bytes<=LIMIT,'Limite de checkpoint excedido');
    const parsed=JSON.parse(s.raw);need(parsed&&Number.isSafeInteger(parsed.version)&&parsed.version>=1&&parsed.version<=4,'Schema legado desconhecido');
    refs.push({fileId:s.fileId,schema:parsed.version,digest:await digest(s.raw,cryptoProvider),bytes:n});
  }
  return refs.sort((a,b)=>a.fileId.localeCompare(b.fileId));
}
async function backupRefs(sources,backups,cryptoProvider){
  need(Array.isArray(backups)&&backups.length===sources.length,'Backup independente incompleto');
  const sourceMap=new Map(sources.map(s=>[s.fileId,s])),ids=new Set(sources.map(s=>s.fileId)),seen=new Set(),refs=[];
  for(const b of backups){
    const s=sourceMap.get(b.sourceId);
    need(s&&!seen.has(b.sourceId)&&id(b.fileId)&&!ids.has(b.fileId)&&typeof b.raw==='string','Referência de backup inválida');
    seen.add(b.sourceId);ids.add(b.fileId);need(b.raw===s.raw,'Readback de backup divergente');
    refs.push({sourceId:b.sourceId,fileId:b.fileId,digest:await digest(b.raw,cryptoProvider)});
  }
  return refs.sort((a,b)=>a.sourceId.localeCompare(b.sourceId));
}
export async function preparePrivatePilot({sources,backups,reconcile,sourceFolderId,backupFolderId,pilotFolderId,cryptoProvider=globalThis.crypto}){
  need(ACTIVE_SCHEMA===4&&!V5_ACTIVATION_ENABLED,'Preparação disponível somente com V4 ativo');
  need([sourceFolderId,backupFolderId,pilotFolderId].every(id)&&new Set([sourceFolderId,backupFolderId,pilotFolderId]).size===3,'Pastas operacionais, backup e piloto devem ser distintas');
  need(typeof reconcile==='function','Motor de conciliação indisponível');
  const legacy=await sourceRefs(sources,cryptoProvider),copies=await backupRefs(sources,backups,cryptoProvider);
  const parsed=sources.map(s=>JSON.parse(s.raw));
  const reconciled=await reconcile(clone(parsed));
  const reconciledRaw=JSON.stringify(reconciled),v4=readSchema(reconciledRaw);
  need(v4.version===4&&byteLength(reconciledRaw)<=LIMIT,'Conciliação V4 inválida');validatePersistedLegacy(v4);
  const plan=await prepareMigration(reconciledRaw,{cryptoProvider});
  const candidateRaw=JSON.stringify(plan.db);need(byteLength(candidateRaw)<=LIMIT,'Candidato excede capacidade de checkpoint');
  const recovery=await prepareRollback(candidateRaw,JSON.stringify({version:4,raw:reconciledRaw,digest:plan.sourceDigest,inventory:plan.inventory}),cryptoProvider);
  const financialBefore=auditFinancialSnapshot(v4),financialAfter=auditFinancialSnapshot(plan.db);
  need(recovery.v4Backup===reconciledRaw&&same(inventory(v4),inventory(plan.db))&&same(financialBefore,financialAfter),'Conservação/reversão inválida');
  return {format:'vida-private-pilot-1',state:'prepared-read-only',sourceFolderId,backupFolderId,pilotFolderId,legacy,copies,reconciledDigest:plan.sourceDigest,candidateDigest:await digest(candidateRaw,cryptoProvider),candidateRaw,reconciledRaw,cardCandidates:plan.candidates.length,activationAllowed:false,distributionAllowed:false,requiresWriterFreeze:true};
}
export async function verifyPrivatePilot({checkpoint,observeLegacy,observeBackups,reconcile,cryptoProvider=globalThis.crypto}){
  need(checkpoint?.format==='vida-private-pilot-1'&&checkpoint.state==='prepared-read-only'&&checkpoint.activationAllowed===false&&checkpoint.distributionAllowed===false&&checkpoint.requiresWriterFreeze===true,'Checkpoint privado inválido');
  need(typeof observeLegacy==='function'&&typeof observeBackups==='function','Observação de origem indisponível');
  const sources=await observeLegacy();const observed=await sourceRefs(sources,cryptoProvider);
  need(same(observed,checkpoint.legacy),'Réplicas legadas mudaram ou ficaram indisponíveis; refaça checkpoint');
  const backups=await observeBackups();const copies=await backupRefs(sources,backups,cryptoProvider);
  need(same(copies,checkpoint.copies),'Backups mudaram; refaça checkpoint');
  const fresh=await preparePrivatePilot({sources,backups,reconcile,sourceFolderId:checkpoint.sourceFolderId,backupFolderId:checkpoint.backupFolderId,pilotFolderId:checkpoint.pilotFolderId,cryptoProvider});
  need(same(fresh,checkpoint),'Candidato ou manifesto divergente; refaça checkpoint');
  // Segunda observação imediatamente após o ensaio; não prova ausência de escritores.
  need(same(await sourceRefs(await observeLegacy(),cryptoProvider),observed),'Origem mudou durante a revisão');
  return {verified:true,state:'prepared-read-only',activationAllowed:false,distributionAllowed:false,requiresWriterFreeze:true};
}
