import {syntheticCards} from './cards-lab.mjs';
import {invoiceId} from '../www/js/schema-v5.mjs';
import {parseCardMoney,nextMonth} from '../www/js/cards-v5.mjs';
import {invoiceSummary,paymentCandidates,previewInvoiceChange,confirmInvoiceChange} from '../www/js/invoices-v5.mjs';
export function syntheticInvoices(){
  const db=syntheticCards();
  db.transactions.push({id:'demo-single',accountId:'demo-card',type:'expense',amount:60000,date:'2026-12-18'},
    ...[30000,20000,50000].map((amount,i)=>({id:'demo-pay-'+(i+1),accountId:'demo-bank',toAccountId:'demo-card',type:'transfer',date:'2026-12-18',amount})));
  return db;
}
const brl=n=>n===null?'Não informado':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
const states={open:'Aberta',closed:'Fechada',future:'Futura',unpaid:'Não paga',partial:'Parcial',paid:'Quitada',overdue:'Atrasada'};
export function mountInvoicesLab(root,{initial=syntheticInvoices(),now=()=>new Date().toISOString(),onCommit=null,referenceDate=null}={}){
  let db=JSON.parse(JSON.stringify(initial)),preview=null,dirty=false;
  const $=id=>root.querySelector('#'+id),value=id=>$(id).value;
  const el=(tag,text)=>{const n=root.ownerDocument.createElement(tag);n.textContent=text;return n};
  const opt=(id,text)=>{const n=el('option',text);n.value=id;return n};
  const card=()=>value('card'),cycle=()=>value('cycle'),asOf=()=>value('asof'),fid=()=>invoiceId(card(),cycle());
  const say=s=>{$('message').textContent=s};
  const discard=()=>{preview=null;$('review').hidden=true};
  const opts=(id,rows)=>$(id).replaceChildren(...rows.map(r=>opt(...r)));
  const rows=(id,values)=>$(id).replaceChildren(...(values.length?values:['Nenhum']).map(s=>el('li',s)));
  if(referenceDate){$('cycle').value=referenceDate.slice(0,7);for(const id of ['asof','purchase','date'])$(id).value=referenceDate;}
  opts('card',db.cardProfiles.map(p=>[p.id,db.accounts.find(a=>a.id===p.accountId).name]));
  function fields(){
    const op=value('operation');
    const set={'tx-field':op==='link-item','group-field':op==='link-group','purchase-field':['link-item','link-group'].includes(op)&&!(op==='link-item'&&$('legacy').checked),'legacy-field':op==='link-item','item-field':op==='unlink-item','payment-field':op==='allocate','allocation-field':op==='revise-allocation','amount-field':['allocate','revise-allocation','opening','reconcile'].includes(op),'date-field':['opening','due-override'].includes(op),'reason-field':['revise-allocation','opening','unlink-opening','reconcile','due-override'].includes(op),'opening-select-field':op==='unlink-opening','opening-field':op==='opening','close-field':op==='close'};
    for(const [k,v] of Object.entries(set))$(k).hidden=!v;
  }
  function render(){
    for(const k of ['items','payments','opening','unallocated','metrics'])$(k).replaceChildren();
    try{
      const s=invoiceSummary(db,card(),cycle(),asOf()), f=s.invoice;
      $('state').textContent=states[s.structural]+' · '+states[s.financial]+(s.materialized?'':' · Prévia não gravada');
      $('dates').textContent=f.startDate+' a '+f.endDate+' · Fecha '+f.closeDate+' · Vence '+f.dueDate;
      for(const [label,n] of [['Total',s.total],['Pago',s.paid],['Restante',s.remaining],['Não alocado no cartão',s.unallocated],['Informado pelo emissor',s.reportedTotal],['Diferença',s.difference]]){
        const d=el('div','');d.append(el('small',label),el('strong',brl(n)));$('metrics').append(d);
      }
      rows('items',s.items.map(r=>r.transaction.id+' · '+brl(r.amount)));
      rows('payments',s.allocations.map(r=>r.transferId+' · '+brl(r.amount)+' · '+r.date));
      rows('opening',s.opening.map(r=>brl(r.amount)+' · '+r.baselineDate));
      const candidates=paymentCandidates(db,card(),asOf());rows('unallocated',candidates.filter(r=>r.unallocated>0).map(r=>r.id+' · '+brl(r.unallocated)));
      const p=db.cardProfiles.find(p=>p.id===card()),unlinked=db.transactions.filter(t=>t.accountId===p.accountId&&['expense','income'].includes(t.type)&&!db.cardInvoiceItems.some(r=>r.transactionId===t.id));
      opts('transaction',unlinked.map(t=>[t.id,t.id+' · '+brl(t.amount)]));opts('group',[...new Set(unlinked.map(t=>t.installment?.group).filter(Boolean))].map(g=>[g,g]));
      opts('item',s.items.map(r=>[r.link.id,r.transaction.id+' · '+brl(r.amount)]));
      opts('transfer',candidates.filter(t=>t.unallocated>0).map(t=>[t.id,t.id+' · '+brl(t.unallocated)]));
      opts('allocation',s.allocations.map(r=>[r.id,r.transferId+' · '+brl(r.amount)]));
      opts('opening-select',s.opening.map(r=>[r.id,brl(r.amount)+' · '+r.baselineDate]));
    }catch(e){$('state').textContent=e.message;$('dates').textContent='';for(const k of ['transaction','group','item','transfer','allocation','opening-select'])opts(k,[])}
    fields();
  }
  function change(){discard();render()}
  for(const id of ['card','cycle','asof'])$(id).onchange=change;
  $('next').onclick=()=>{try{$('cycle').value=nextMonth(cycle());change()}catch(e){say(e.message)}};
  $('prev').onclick=()=>{try{const d=new Date(cycle()+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);$('cycle').value=d.toISOString().slice(0,7);change()}catch(e){say(e.message)}};
  $('operation').onchange=()=>{discard();fields()};$('legacy').onchange=fields;$('invoice-form').oninput=discard;
  const markEdited=()=>{dirty=true;};
  $('invoice-form').addEventListener('input',markEdited);
  $('invoice-form').addEventListener('change',markEdited);
  $('invoice-form').onsubmit=e=>{
    e.preventDefault();discard();try{
      const type=value('operation'),op={type,invoiceId:fid()};
      if(type==='generate')Object.assign(op,{cardId:card(),competence:cycle()});
      if(type==='link-group')Object.assign(op,{cardId:card(),group:value('group'),purchaseDate:value('purchase')});
      if(type==='link-item')Object.assign(op,{transactionId:value('transaction'),legacy:$('legacy').checked,purchaseDate:$('legacy').checked?null:value('purchase')});
      if(type==='unlink-item')op.itemId=value('item');
      if(type==='allocate')Object.assign(op,{transferId:value('transfer'),amount:parseCardMoney(value('amount'))});
      if(type==='revise-allocation')Object.assign(op,{allocationId:value('allocation'),amount:parseCardMoney(value('amount')),reason:value('reason')});
      if(type==='opening')Object.assign(op,{amount:parseCardMoney(value('amount')),baselineDate:value('date'),reason:value('reason'),confirmOpening:$('confirm-opening').checked});
      if(type==='unlink-opening')Object.assign(op,{openingId:value('opening-select'),reason:value('reason')});
      if(type==='reconcile')Object.assign(op,{reportedTotal:parseCardMoney(value('amount'),{signed:true}),reason:value('reason')});
      if(type==='due-override')Object.assign(op,{dueDate:value('date'),reason:value('reason')});
      if(type==='close')op.confirmCutoffComplete=$('confirm-cutoff').checked;
      preview=previewInvoiceChange(db,op,{asOf:asOf(),now:now()});const s=preview.summary;
      $('review-text').textContent=s.invoice.competence+' · '+states[s.structural]+' / '+states[s.financial]+'\nTotal '+brl(s.total)+' · Pago '+brl(s.paid)+' · Restante '+brl(s.remaining)+'\nDiferença '+brl(s.difference)+'\nVencimento '+s.invoice.dueDate+(preview.distribution?'\nDistribuição: '+preview.distribution.links.map(r=>r.competence+' · '+brl(r.amount)).join('; '):'')+'\nNenhum lançamento financeiro será criado ou alterado.';
      $('review').hidden=false;say('');
    }catch(e){say(e.message)}
  };
  $('cancel').onclick=()=>{discard();say('Cancelado')};
  $('confirm').onclick=()=>{
    if(!preview)return;
    const p=preview,finish=next=>{db=next;discard();render();say('Confirmado na base sintética.');dirty=false;root.dispatchEvent(new root.ownerDocument.defaultView.Event('vida-draft-state'))},fail=e=>{discard();say(e.message)};
    try{if(onCommit){$('confirm').disabled=true;Promise.resolve(onCommit(p)).then(finish,fail).finally(()=>$('confirm').disabled=false);}
      else finish(confirmInvoiceChange(db,p,{confirmed:true}));}catch(e){fail(e)}
  };
  render();
  return {snapshot:()=>JSON.parse(JSON.stringify(db)),hasDraft:()=>dirty||preview!==null};
}
if(typeof document!=='undefined'&&document.querySelector('#invoices-lab'))mountInvoicesLab(document.querySelector('#invoices-lab'));
