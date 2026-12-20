// Asynchronous boundary for V5 candidate forms. No global db, production
// storage or synchronous saveDB fallback. The rendered revision is mandatory.
import './operational-form-plan.js';
import {canonical,LEGACY_COLLECTIONS} from './schema-v5.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
export function createV5FormController(runtime){
  const proposals=new WeakMap(),receipts=new WeakMap();
  const freezeCopy=value=>{if(value==null)return null;const object=clone(value);const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};return freeze(object);};
  function preview(revision,commands){
    const state=runtime.get();
    need(state.db.version===5&&state.revision===revision,'Formulário desatualizado; reabra antes de gravar');
    need(Array.isArray(commands)&&commands.length>0,'Nenhuma alteração');
    const next=globalThis.VidaOperationalPlan.apply(state.db,commands),seen=new Set(),inverse=[];
    for(const {collection,action,id,record} of commands){
      if(collection==='settings'){
        inverse.unshift({collection:'settings',action:'edit',id:'settings',record:clone(state.db.settings)});continue;
      }
      need(LEGACY_COLLECTIONS.includes(collection),'Coleção não permitida');
      need(['create','edit','delete'].includes(action)&&typeof id==='string'&&id.length>0,'Comando inválido');
      const key=JSON.stringify([collection,id]);
      need(!seen.has(key),'Registro repetido na operação');seen.add(key);
      const rows=state.db[collection],at=rows.findIndex(r=>r.id===id),old=at<0?null:clone(rows[at]);
      if(action==='create'){
        need(at<0&&record?.id===id,'ID inválido ou duplicado');
        inverse.unshift({collection,action:'delete',id});
      }else if(action==='edit'){
        need(at>=0&&record?.id===id,'Registro ausente ou ID alterado');
        inverse.unshift({collection,action:'edit',id,record:old});
      }else{
        need(at>=0,'Registro ausente');
        inverse.unshift({collection,action:'create',id,record:old});
      }
    }
    need(canonical(state.db)!==canonical(next),'Nenhuma alteração efetiva');
    const guarded=runtime.previewLedger(next);
    need(guarded.revision===revision,'Base alterada durante revisão');
    const proposal=Object.freeze({revision,changes:Object.freeze(commands.map(c=>Object.freeze({
      collection:c.collection,action:c.action,id:c.id,
      before:freezeCopy(c.collection==='settings'?state.db.settings:state.db[c.collection].find(r=>r.id===c.id)),
      after:freezeCopy(c.collection==='settings'?next.settings:next[c.collection].find(r=>r.id===c.id))
    })))});
    proposals.set(proposal,{guarded,inverse});
    return proposal;
  }
  async function confirm(proposal,approved){
    need(approved===true,'Confirmação obrigatória');
    const entry=proposals.get(proposal);need(entry,'Prévia inválida ou já utilizada');
    // Consume before the first await to block double clicks. Retry requires review.
    proposals.delete(proposal);
    const state=await runtime.saveLedger(entry.guarded,true);
    const receipt=Object.freeze({revision:state.revision});
    receipts.set(receipt,entry.inverse);
    return {state,receipt};
  }
  function previewUndo(receipt){
    const inverse=receipts.get(receipt);need(inverse,'Desfazer inválido');
    return preview(receipt.revision,inverse);
  }
  return {preview,confirm,previewUndo};
}
