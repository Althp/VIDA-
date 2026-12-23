// Single candidate boundary for the app's generic ledger operations. Never
// writes directly to localStorage or to the V4 production key.
import {readSchema,LEGACY_COLLECTIONS} from './schema-v5.mjs';

const need=(v,m)=>{if(!v)throw Error(m)};
const copy=x=>JSON.parse(JSON.stringify(x));
export function createV5OperationalRoutes(runtime,transport){
  need(runtime?.previewLedger&&runtime?.saveLedger&&runtime?.syncDrive,'Controlador V5 inválido');
  const previewChange=(collection,{action,id,record})=>{
    need(LEGACY_COLLECTIONS.includes(collection),'Coleção não permitida');
    need(['create','edit','delete','undo'].includes(action),'Ação não permitida');
    const next=runtime.get().db;need(next.version===5,'Schema V5 não ativo no candidato');
    const index=next[collection].findIndex(x=>x.id===(id||record?.id));
    if(action==='create'||(action==='undo'&&index<0)){
      need(index<0&&record?.id,'ID duplicado ou ausente');next[collection].push(copy(record));
    }else if(action==='delete'){
      need(index>=0,'Registro ausente');next[collection].splice(index,1);
    }else{
      need(index>=0&&record?.id===next[collection][index].id,'ID alterado ou registro ausente');
      next[collection][index]=copy(record);
    }
    return runtime.previewLedger(next);
  };
  const previewImport=raw=>{
    const incoming=readSchema(raw);need(incoming.version===5,'Importação V4 requer migração explícita');
    // Import/restore of card collections is not supported by a generic copy.
    // The guarded preview rejects tampering with card links and metadata.
    return runtime.previewLedger(incoming);
  };
  const confirm=(preview,approved)=>runtime.saveLedger(preview,approved);
  const previewCard=(operation,asOf)=>runtime.preview('card',operation,asOf);
  const previewInvoice=(operation,asOf)=>runtime.preview('invoice',operation,asOf);
  const previewAssistant=(operation,asOf)=>runtime.preview('assistant',operation,asOf);
  const confirmSpecial=(preview,approved)=>runtime.confirm(preview,approved);
  const restore=(backupKey,selection)=>runtime.previewRecovery(backupKey,selection);
  const sync=(options)=>{need(transport,'Transporte Drive V5 indisponível');return runtime.syncDrive(transport,options)};
  // Caller decides when to run the timer and whether it has a valid token;
  // the same guards, backups and conflict handling apply to manual/automatic.
  const syncAutomatic=(eligible,options)=>{
    need(eligible===true,'Sincronização automática sem autorização válida');
    return sync(options);
  };
  return {previewChange,previewImport,confirm,previewCard,previewInvoice,previewAssistant,confirmSpecial,
    restore,sync,syncAutomatic,backup:()=>runtime.backup(),state:()=>runtime.get()};
}
