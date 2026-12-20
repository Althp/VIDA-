import {LEGACY_COLLECTIONS,CARD_COLLECTIONS,cardId} from '../www/js/schema-v5.mjs';
import {cardSummary,parseCardMoney,previewCardChange,confirmCardChange,nextMonth,compareReportedAvailable} from '../www/js/cards-v5.mjs';
export function syntheticCards() {
  return {version:5,settings:{name:'Homologação'},meta:{sync:{device:'lab',clock:0,tombstones:Object.fromEntries([...LEGACY_COLLECTIONS,...CARD_COLLECTIONS].map(k=>[k,{}]))}},
    ...Object.fromEntries([...LEGACY_COLLECTIONS,...CARD_COLLECTIONS].map(k=>[k,[]])),
    accounts:[{id:'demo-bank',name:'Banco exemplo',type:'checking',initial:1000000},{id:'demo-card',name:'Cartão exemplo',type:'credit',initial:0},{id:'demo-existing',name:'Conta crédito existente',type:'credit',initial:-12500}],
    cardProfiles:[{id:cardId('demo-card'),accountId:'demo-card',status:'active',issuer:'Banco exemplo',baselineDate:null}],
    cardTerms:[{id:'demo-terms',cardId:cardId('demo-card'),effectiveCycle:'2026-12',creditLimit:500000,closeDay:25,dueDay:5,dueMonthOffset:1,cutDayRule:'include'}],
    transactions:[1,2,3].map((n)=>({id:'demo-purchase-'+n,type:'expense',accountId:'demo-card',date:['2026-12-18','2027-01-18','2027-02-18'][n-1],amount:40000,installment:{group:'demo-group',index:n,total:3}}))};
}
const brl=n=>n===null?'Não informado':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(n/100);
export function mountCardsLab(root,{initial=syntheticCards(),asOf='2026-12-18',now=()=>new Date().toISOString(),onCommit=null,uid=null}={}) {
  let db=JSON.parse(JSON.stringify(initial)),selected=db.cardProfiles[0]?.id,preview=null,dirty=false,counter=0;
  const makeId=uid||(()=>{let id;do{id='lab-'+(++counter)}while(db.accounts.some(a=>a.id===id)||db.cardLimitAdjustments.some(a=>a.id===id));return id;});
  const $=id=>root.querySelector('#'+id);
  const val=id=>$(id).value;
  const say=s=>{$('message').textContent=s};
  const node=(tag,txt,cls)=>{const el=root.ownerDocument.createElement(tag);el.textContent=txt;if(cls)el.className=cls;return el};
  const option=(value,label)=>{const o=node('option',label);o.value=value;return o};
  const summaries=()=>db.cardProfiles.map(p=>cardSummary(db,p.id,asOf));
  function discard(){preview=null;$('preview').hidden=true}
  function fields() {
    const op=val('operation');
    for(const [id,show] of Object.entries({'new-fields':op==='register-new','existing-fields':op==='register-existing','profile-fields':['register-new','register-existing','edit-profile'].includes(op),'term-fields':['register-new','register-existing','terms'].includes(op),'adjust-fields':op==='adjust','reverse-fields':op==='reverse-adjust','reason-fields':['adjust','reverse-adjust'].includes(op)}))$(id).hidden=!show;
  }
  function loadFields(){
    const p=db.cardProfiles.find(p=>p.id===selected), s=p?cardSummary(db,p.id,asOf):null;
    if(val('operation')==='edit-profile')for(const k of ['issuer','nickname','brand','last4'])$(k).value=p?.[k]??'';
    if(val('operation')==='terms'&&s){
      const latest=s.revisions.at(-1),base=latest?.effectiveCycle>s.cycle?latest.effectiveCycle:s.cycle;
      const t=latest||s.terms;$('cycle').value=latest?nextMonth(base):asOf.slice(0,7);
      if(t){$('limit').value=t.creditLimit===null?'':(t.creditLimit/100).toFixed(2).replace('.',',');$('close').value=t.closeDay;$('due').value=t.dueDay;$('offset').value=t.dueMonthOffset;$('cut').value=t.cutDayRule;}
    }else if(['register-new','register-existing'].includes(val('operation'))){
      for(const k of ['issuer','nickname','brand','last4','limit'])$(k).value='';
      $('cycle').value=asOf.slice(0,7);$('close').value=25;$('due').value=5;$('offset').value=1;$('cut').value='include';
    }
    fields();
  }
  function render(){
    const list=summaries(),filter=val('filter');
    const visible=list.filter(s=>filter==='all'||s.status===filter);
    $('cards').replaceChildren(...visible.map(s=>{
      const b=node('button','','card');b.type='button';b.setAttribute('aria-pressed',String(selected===s.id));
      b.append(node('strong',s.name+(s.nickname?' · '+s.nickname:'')),node('div',brl(s.available),'amount'),node('small','Disponível estimado · '+(s.status==='active'?'Ativo':'Arquivado')));
      b.onclick=()=>{selected=s.id;discard();render();loadFields()};return b;
    }));
    if(!visible.length)$('cards').append(node('p','Nenhum cartão nesta lista.','muted'));
    const accounts=db.accounts.filter(a=>a.type==='credit'&&!db.cardProfiles.some(p=>p.accountId===a.id));
    $('unregistered').replaceChildren(...accounts.map(a=>node('p',a.name+' · saldo inicial '+brl(a.initial??0))));
    if(!accounts.length)$('unregistered').append(node('p','Nenhuma conta pendente.','muted'));
    $('account').replaceChildren(...accounts.map(a=>option(a.id,a.name)));
    const s=list.find(x=>x.id===selected);
    $('selected-title').textContent=s?.name||'Selecione um cartão';
    $('comparison').textContent='';
    $('summary').replaceChildren();$('history-list').replaceChildren();$('adjustment').replaceChildren();
    if(s){
      const details=node('div','','details');
      for(const [label,n] of [['Limite contratado',s.limit],['Usado estimado',s.used],['Saldo até hoje',s.balance],['Compromisso total',s.commitment],['Disponível estimado',s.available],['Saldo inicial a conciliar',s.pendingOpening],['Ajustes vigentes',s.adjustments],['Excesso',s.excess]]){
        const el=node('div','');el.append(node('small',label),node('p',brl(n),label==='Excesso'&&n>0?'warn':''));details.append(el);
      }
      $('summary').append(details,node('p',s.terms?'Fechamento dia '+s.terms.closeDay+' · Vencimento dia '+s.terms.dueDay+' · Competência '+s.cycle:'Regras de faturamento não informadas.','muted'),
        node('p','Estimativa baseada no histórico, incluindo parcelas futuras. Liberação pelo emissor pode ser diferente.','muted'));
      for(const t of s.revisions)$('history-list').append(node('li',t.effectiveCycle+' · '+brl(t.creditLimit)+' · fecha '+t.closeDay+', vence '+t.dueDay));
      for(const r of s.adjustmentHistory){
        $('history-list').append(node('li',r.date+' · '+brl(r.signedDelta)+' · '+r.reason+(r.reverses?' (reversão)':'')));
        if(!r.reverses&&!s.adjustmentHistory.some(a=>a.reverses===r.id))$('adjustment').append(option(r.id,r.reason+' · '+brl(r.signedDelta)));
      }
    }
  }
  function terms(){return {effectiveCycle:val('cycle'),creditLimit:parseCardMoney(val('limit'),{optional:true}),closeDay:Number(val('close')),dueDay:Number(val('due')),dueMonthOffset:Number(val('offset')),cutDayRule:val('cut')}}
  function identity(){return Object.fromEntries(['issuer','nickname','brand','last4'].map(k=>[k,val(k)]))}
  $('date').value=asOf;$('cycle').value=asOf.slice(0,7);
  $('compare').onclick=()=>{try{const r=compareReportedAvailable(db,selected,asOf,parseCardMoney(val('reported'),{signed:true}));
    $('comparison').textContent=r.difference===null?'Limite contratado não informado.':'Diferença informada − estimada: '+brl(r.difference)+' (sem alterar saldo ou limite).';
  }catch(e){$('comparison').textContent=e.message}};
  $('filter').onchange=()=>{discard();render()};
  $('operation').onchange=()=>{discard();loadFields();say('')};
  $('card-form').oninput=discard;
  const markEdited=()=>{dirty=true;};
  $('card-form').addEventListener('input',markEdited);
  $('card-form').addEventListener('change',markEdited);
  $('card-form').onsubmit=e=>{
    e.preventDefault();discard();
    try{
      const kind=val('operation');let op;
      if(kind==='register-new')op={type:'register',mode:'new',accountId:makeId(),name:val('name'),initialDebt:parseCardMoney(val('debt')),confirmInitialDebt:$('confirm-debt').checked,...identity(),terms:terms()};
      else if(kind==='register-existing')op={type:'register',mode:'existing',accountId:val('account'),confirmExisting:$('confirm-existing').checked,...identity(),terms:terms()};
      else if(kind==='edit-profile')op={type:kind,cardId:selected,...identity()};
      else if(kind==='terms')op={type:kind,cardId:selected,terms:terms()};
      else if(kind==='status')op={type:kind,cardId:selected,status:db.cardProfiles.find(p=>p.id===selected)?.status==='active'?'archived':'active'};
      else if(kind==='adjust')op={type:kind,cardId:selected,id:makeId(),date:val('date'),signedDelta:parseCardMoney(val('delta'),{signed:true}),reason:val('reason')};
      else op={type:'reverse-adjust',cardId:selected,adjustmentId:val('adjustment'),date:val('date'),reason:val('reason')};
      preview=previewCardChange(db,op,{asOf,now:now()});
      const s=preview.summary, effective=preview.effectiveSummary;
      $('preview-text').textContent=s.name+' · '+(s.status==='active'?'Ativo':'Arquivado')+'\nLimite atual: '+brl(s.limit)+' · Disponível: '+brl(s.available)+(effective?'\nVigência '+op.terms.effectiveCycle+': '+brl(effective.limit)+' · Disponível estimado: '+brl(effective.available):'')+'\nSaldo financeiro: '+brl(s.balance)+'\nNenhum lançamento será criado ou alterado.';
      $('preview').hidden=false;say('');
    }catch(e){say(e.message)}
  };
  $('cancel').onclick=()=>{discard();say('Alteração cancelada.')};
  $('confirm').onclick=()=>{
    if(!preview)return;
    const p=preview, finish=next=>{db=next;selected=p.summary.id;discard();$('filter').value='all';render();loadFields();say('Alteração confirmada somente na base de homologação.');dirty=false;root.dispatchEvent(new root.ownerDocument.defaultView.Event('vida-draft-state'))}, fail=e=>{discard();say(e.message)};
    try{if(onCommit){$('confirm').disabled=true;Promise.resolve(onCommit(p)).then(finish,fail).finally(()=>$('confirm').disabled=false);}
      else finish(confirmCardChange(db,p,{confirmed:true}));}catch(e){fail(e)}
  };
  render();loadFields();
  return {snapshot:()=>JSON.parse(JSON.stringify(db)),hasDraft:()=>dirty||preview!==null||val('reported')!==''};
}
if(typeof document!=='undefined'&&document.querySelector('#cards-lab'))mountCardsLab(document.querySelector('#cards-lab'));
