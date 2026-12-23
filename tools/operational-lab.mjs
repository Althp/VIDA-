import '../www/js/operational-form-plan.js';
import {parseCardMoney} from '../www/js/cards-v5.mjs';
const Plan=globalThis.VidaOperationalPlan;
const types=[['expense','Despesa'],['income','Receita']];
const typesAcc=[['checking','Conta corrente'],['savings','Poupança'],['cash','Dinheiro'],['invest','Investimentos']];
const labels={tasks:'Tarefas',events:'Agenda',accounts:'Contas',categories:'Categorias e orçamento',goals:'Metas',rules:'Recorrências',transactionTemplates:'Modelos',accountClosings:'Fechamento diário',bills:'Contas avulsas',settings:'Ajustes'};
const civil=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function mountOperationalLab(root,{state,forms,asOf,now,cryptoProvider,run,onCommitted}){
  const doc=root.ownerDocument,$=id=>root.querySelector('#'+id);
  const el=(tag,text)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;return n};
  const options=(node,entries)=>{node.replaceChildren(...entries.map(([v,l])=>{const o=el('option',l);o.value=v;return o}))};
  const collection=$('op-collection'),action=$('op-action'),record=$('op-record'),fields=$('op-fields'),summary=$('op-summary'),confirm=$('op-confirm');
  let proposal=null,inputs=new Map();
  const drop=()=>{proposal=null;summary.textContent='';confirm.disabled=true};
  const field=(key,label,kind='text',value='',choices=[])=>{
    const labelNode=el('label',label),input=el(kind==='select'?'select':'input');
    input.id='op-field-'+key;if(kind==='select'){options(input,choices);input.value=String(value??'');}
    else{input.type=kind==='money'?'text':kind;if(kind==='money'){input.inputMode='decimal';input.value=Number.isSafeInteger(value)?(value/100).toFixed(2).replace('.',','):String(value??'');}else if(kind==='checkbox')input.checked=!!value;else input.value=value??'';}
    labelNode.append(input);fields.append(labelNode);inputs.set(key,{input,kind});
  };
  const selected=()=>collection.value==='settings'?state.db.settings:state.db[collection.value].find(r=>r.id===record.value);
  function buildFields(){
    drop();fields.replaceChildren();inputs=new Map();
    const key=collection.value,op=action.value,r=op==='create'?{}:(selected()||{});
    record.disabled=op==='create'||key==='accountClosings'||key==='settings'||op==='materialize';
    if(op==='delete'||op==='toggle'||op==='materialize')return;
    if(op==='deposit'||op==='withdraw'){field('amount','Valor (R$)','money','');return}
    if(key==='settings'){field('name','Nome fictício','text',state.db.settings.name);field('theme','Tema','select',state.db.settings.theme||'auto',[['auto','Automático'],['light','Claro'],['dark','Escuro']]);field('haptics','Vibração (preferência)','checkbox',state.db.settings.haptics??true);return}
    if(key==='accountClosings'){field('date','Data','date',asOf);for(const a of state.db.accounts)field('balance:'+a.id,a.name+' (R$)','money','0,00');return}
    if(key==='tasks'){
      field('title','Tarefa','text',r.title);field('due','Prazo','date',r.due);field('time','Hora','time',r.time);
      field('priority','Prioridade','select',r.priority||'med',[['low','Baixa'],['med','Média'],['high','Alta']]);field('notes','Notas','text',r.notes);
    }else if(key==='events'){
      field('title','Evento','text',r.title);field('date','Data','date',r.date||asOf);field('start','Início','time',r.start);field('end','Fim','time',r.end);field('location','Local','text',r.location);field('notes','Notas','text',r.notes);field('reminder','Lembrete','select',r.reminder||'none',[['none','Sem lembrete'],['at','Na hora'],['30','30 min antes']]);
    }else if(key==='accounts'){
      field('name','Nome','text',r.name);field('type','Tipo','select',r.type||'checking',r.type==='credit'?[...typesAcc,['credit','Cartão (perfil protegido)']]:typesAcc);field('initial','Saldo inicial (R$)','money',r.initial??0);
    }else if(key==='categories'){
      field('name','Nome','text',r.name);field('type','Tipo','select',r.type||'expense',types);field('budget','Orçamento (R$)','money',r.budget??0);
    }else if(key==='goals'){
      field('name','Meta','text',r.name);field('target','Objetivo (R$)','money',r.target??0);field('saved','Guardado (R$)','money',r.saved??0);field('deadline','Prazo','date',r.deadline);
    }else if(key==='bills'){
      field('description','Descrição','text',r.description);field('kind','Tipo','select',r.kind||'payable',[['payable','A pagar'],['receivable','A receber']]);
      field('amount','Valor (R$)','money',r.amount??0);field('dueDate','Vencimento','date',r.dueDate||asOf);
      field('accountId','Conta','select',r.accountId||state.db.accounts[0]?.id,state.db.accounts.map(a=>[a.id,a.name]));
    }else{
      field('description','Descrição','text',r.description);field('type','Tipo','select',r.type||'expense',types);field('amount','Valor (R$)','money',r.amount??0);
      field('accountId','Conta','select',r.accountId||state.db.accounts[0]?.id,state.db.accounts.map(a=>[a.id,a.name]));
      field('categoryId','Categoria','select',r.categoryId||'', [['','Sem categoria'],...state.db.categories.map(c=>[c.id,c.name+' · '+c.type])]);
      if(key==='rules'){field('day','Dia do mês','number',r.day||1);field('active','Ativa','checkbox',r.active??true)}
    }
  }
  function buildCollection(){
    const key=collection.value;
    const acts=key==='settings'?[['settings','Alterar ajustes']]:key==='accountClosings'?[['closing','Registrar fechamento']]:[['create','Criar'],['edit','Editar'],['delete','Excluir']];
    if(key==='tasks'||key==='rules')acts.push(['toggle',key==='tasks'?'Concluir / reabrir':'Ativar / pausar']);
    if(key==='bills')acts.push(['settle','Baixar'],['cancel','Cancelar'],['reopen','Reabrir']);
    if(key==='rules')acts.push(['materialize','Gerar recorrências devidas']);
    if(key==='goals')acts.push(['deposit','Guardar'],['withdraw','Resgatar']);
    options(action,acts);options(record,(key==='settings'?[]:state.db[key]).map(r=>[r.id,r.title||r.name||r.description||r.id]));buildFields();
  }
  options(collection,Object.entries(labels));collection.onchange=buildCollection;action.onchange=buildFields;record.onchange=buildFields;fields.oninput=drop;
  $('op-form').onsubmit=e=>{
    e.preventDefault();drop();
    try{
      const key=collection.value,op=action.value,old=selected(),data={};
      for(const [name,{input,kind}] of inputs){
        data[name]=kind==='money'?parseCardMoney(input.value,{signed:name==='initial'||name.startsWith('balance:')}):kind==='checkbox'?input.checked:kind==='number'?Number(input.value):input.value.trim();
      }
      const epoch=Date.parse(now()),id=op==='create'?'lab-op-'+cryptoProvider.randomUUID():old?.id;
      let commands;
      if(op==='settings')commands=Plan.settings(state.db,data);
      else if(op==='closing'){if(!civil(data.date))throw Error('Data inválida');commands=Plan.closing(state.db,data.date,state.db.accounts.map(a=>({accountId:a.id,balance:data['balance:'+a.id]})),{today:asOf,now:epoch});}
      else if(op==='delete')commands=Plan.remove(state.db,key,id);
      else if(op==='toggle')commands=key==='tasks'?Plan.taskToggle(state.db,id,epoch):Plan.upsert(state.db,key,id,{active:!old.active},{edit:true});
      else if(key==='bills'&&['settle','cancel','reopen'].includes(op))commands=op==='settle'?VidaBillV4.settle(state.db,id,asOf,epoch):op==='cancel'?VidaBillV4.cancel(state.db,id,epoch):VidaBillV4.reopen(state.db,id,epoch);
      else if(op==='deposit'||op==='withdraw')commands=Plan.deposit(state.db,id,data.amount,op==='deposit'?1:-1);
      else if(op==='materialize')commands=Plan.recurring(state.db,asOf,{deterministic:true});
      else{
        if(key==='tasks'&&op==='create')Object.assign(data,{done:false,createdAt:epoch});
        if(key==='events')Object.assign(data,{notified:false,color:old?.color||'#007aff'});
        if(key==='accounts'||key==='categories'||key==='goals')data.color=old?.color||'#007aff';
        if(key==='categories')data.icon=old?.icon||'layers';
        if(key==='transactionTemplates')Object.assign(data,{updatedAt:epoch,...(op==='create'?{createdAt:epoch}:{})});
        if(key==='bills'){
          const fields={...data,status:old?.status||'pending',settledDate:old?.settledDate||null};
          commands=op==='create'?VidaBillV4.create(state.db,id,fields,epoch):VidaBillV4.edit(state.db,id,fields,epoch);
        }else commands=Plan.upsert(state.db,key,id,data,{edit:op==='edit'});
      }
      if(key==='rules'&&op!=='delete'&&op!=='materialize'){
        const candidate=Plan.apply(state.db,commands);
        commands.push(...Plan.recurring(candidate,asOf,{deterministic:true}));
      }
      if(!commands.length)throw Error('Nenhuma recorrência vencida para gerar');
      proposal=forms.preview(state.revision,commands);
      summary.textContent=commands.map(c=>c.action+' · '+c.collection+' · '+(c.record?.title||c.record?.name||c.record?.description||c.id)+(c.record&&Number.isSafeInteger(c.record.amount)?' · R$ '+(c.record.amount/100).toFixed(2):'')).join('\n')+'\nRevisão '+state.revision+' · Confirme antes de gravar.';
      confirm.disabled=false;
    }catch(error){summary.textContent=error.message}
  };
  confirm.onclick=()=>run(async()=>{if(!proposal)throw Error('Revise antes de confirmar');const result=await forms.confirm(proposal,true);onCommitted(result)});
  buildCollection();
}
