// Local shared mock transport for the lab. No Google API calls or credentials.
// CAS and ancestor history use a separate homologation key.
import {LAB_PREFIX} from '../www/js/vida-v5-runtime.mjs';
import {canonical,readSchema} from '../www/js/schema-v5.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const comparable=raw=>{const db=readSchema(raw);if(db.meta.sync)delete db.meta.sync.device;return canonical(db)};
export function createLabTransport(storage,{channel='demo'}={}){
  need(/^[a-zA-Z0-9_-]{1,50}$/.test(channel),'Canal inválido');
  const key=LAB_PREFIX+'transport.'+channel;
  const readState=()=>{const raw=storage.getItem(key);need(raw,'Nuvem de teste ainda não inicializada');const value=JSON.parse(raw);need(Array.isArray(value.history)&&value.history.length,'Histórico inválido');return {raw,value}};
  const current=v=>v.history.at(-1);
  const initialize=raw=>{
    readSchema(raw);if(storage.getItem(key)===null){
      const value=JSON.stringify({history:[{revision:'0',raw}]});storage.setItem(key,value);need(storage.getItem(key)===value,'Inicialização não confirmada');
    }
  };
  async function read(){const {value}=readState();return {fileId:'lab-'+channel,...current(value)}}
  async function hasAncestor(ancestor,head){
    const {value}=readState();if(current(value).revision!==head)return false;
    const known=ancestor.revision===null?value.history[0]:value.history.find(r=>r.revision===ancestor.revision);
    return !!known&&comparable(known.raw)===comparable(ancestor.raw);
  }
  async function publish(revision,raw){
    const state=readState();need(current(state.value).revision===revision,'Revisão remota concorrente; sincronize novamente');need(readSchema(current(state.value).raw).version===5&&readSchema(raw).version===5,'Nunca sobrescrever V4');
    const receipt={revision:String(Number(revision)+1),raw};
    const next=JSON.stringify({history:[...state.value.history,receipt]});
    need(storage.getItem(key)===state.raw,'Revisão remota concorrente');storage.setItem(key,next);need(storage.getItem(key)===next,'Envio remoto não confirmado');return receipt;
  }
  return {initialize,read,hasAncestor,publish};
}
