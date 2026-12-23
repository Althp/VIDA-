'use strict';
// Shared by the real V4 transaction sheet and the isolated V5 controller.
// Pure command preparation: no storage, DOM, global DB or side effects.
globalThis.VidaTransactionPlan=Object.freeze((()=>{
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const copy=x=>JSON.parse(JSON.stringify(x));
  function split(amount,count,totalMode=false){
    if(!Number.isSafeInteger(amount)||amount<=0||!Number.isInteger(count)||count<1||count>24)return null;
    if(!totalMode)return Number.isSafeInteger(amount*count)?Array(count).fill(amount):null;
    if(amount<count)return null;
    const base=Math.floor(amount/count),remainder=amount%count;
    return Array.from({length:count},(_,i)=>base+(i<remainder?1:0));
  }
  function shift(date,offset){
    const [year,month,day]=date.split('-').map(Number);
    const next=new Date(0);next.setUTCFullYear(year,month-1+offset,1);
    const end=new Date(next);end.setUTCMonth(end.getUTCMonth()+1,0);
    next.setUTCDate(Math.min(day,end.getUTCDate()));
    return next.toISOString().slice(0,10);
  }
  const command=(action,id,record)=>({collection:'transactions',action,id,...(record?{record}: {})});
  function plan(rows,{action,id,data,parts=1,totalMode=false,uid,now=Date.now}){
    need(Array.isArray(rows),'Lançamentos inválidos');
    if(action==='create'){
      const amounts=split(data.amount,parts,totalMode);
      need(amounts,'Informe um valor que permita dividir as parcelas.');
      need(data.type!=='transfer'||parts===1,'Transferência não pode ser parcelada');
      const group=parts>1?uid():null;
      const commands=amounts.map((amount,i)=>{
        const record={id:uid(),...copy(data),amount,date:i===0?data.date:shift(data.date,i),createdAt:now()};
        if(group)record.installment={group,index:i+1,total:parts};
        return command('create',record.id,record);
      });
      need(new Set(commands.map(c=>c.id)).size===commands.length&&!commands.some(c=>rows.some(r=>r.id===c.id)),'ID de lançamento duplicado');
      return {commands,amounts};
    }
    const existing=rows.find(t=>t.id===id);need(existing,'Lançamento não encontrado');
    need(!existing.refundOf&&!rows.some(t=>t.refundOf===id),'Use o formulário de devolução vinculada antes de editar ou excluir este lançamento.');
    const inst=existing.installment;
    const group=inst?.group?rows.filter(t=>t.installment?.group===inst.group).sort((a,b)=>(a.installment.index||0)-(b.installment.index||0)):[existing];
    if(action==='delete')return {commands:group.map(t=>command('delete',t.id)),snapshot:copy(group)};
    need(action==='edit','Ação inválida');
    need(!inst||data.type!=='transfer','Escolha despesa ou receita');
    if(group.length===1)return {commands:[command('edit',id,{...copy(existing),...copy(data)})]};
    const idx=inst.index||1,changeAmount=Number(existing.amount)!==data.amount;
    return {commands:group.map(t=>{
      const i=t.installment?.index||1;
      const record={...copy(t),type:data.type,categoryId:data.categoryId,accountId:data.accountId,toAccountId:null,date:i===idx?data.date:shift(data.date,i-idx),note:data.note};
      if(changeAmount)record.amount=data.amount;
      return command('edit',t.id,record);
    })};
  }
  function apply(rows,commands){
    const next=copy(rows);
    for(const c of commands){
      const i=next.findIndex(r=>r.id===c.id);
      if(c.action==='create'){need(i<0,'ID duplicado');next.push(copy(c.record))}
      else if(c.action==='edit'){need(i>=0,'Registro ausente');next[i]=copy(c.record)}
      else if(c.action==='delete'){need(i>=0,'Registro ausente');next.splice(i,1)}
      else throw Error('Ação inválida');
    }
    return next;
  }
function assistantRows(db,draft,{today,validDate}) {
  if (!draft || typeof draft.id !== 'string' || !draft.id || !['payment', 'purchase'].includes(draft.kind)) return { error: 'Operação inválida.' };
  const origin = db.accounts.find(a=>a.id===draft.accountId);
  const dest = db.accounts.find(a=>a.id===draft.toAccountId);
  if (!origin) return { error: 'Escolha a conta de origem.' };
  if (!validDate(draft.date)) return { error: 'Informe uma data válida.' };
  if (!Number.isSafeInteger(draft.amount) || draft.amount <= 0) return { error: 'Informe um valor válido maior que zero.' };
  if (draft.kind === 'payment') {
    if (origin.type === 'credit' || !dest || dest.type !== 'credit' || origin.id === dest.id) return { error: 'Escolha uma conta pagadora e um cartão diferentes.' };
    if (draft.date > today) return { error: 'Registre apenas pagamentos já realizados (até hoje).' };
    return { rows: [{ id: draft.id + ':1', type: 'transfer', accountId: origin.id, toAccountId: dest.id, categoryId: null, amount: draft.amount, date: draft.date, note: String(draft.note || 'Pagamento de cartão').slice(0,60) }], total: draft.amount };
  }
  if (draft.cardOnly && origin.type !== 'credit') return { error: 'Escolha o cartão de crédito.' };
  if (!['expense','income'].includes(draft.type)) return { error: 'Tipo de lançamento inválido.' };
  const cat = db.categories.find(c=>c.id===draft.categoryId);
  if (!cat || cat.type !== draft.type) return { error: 'Escolha uma categoria válida.' };
  const n = draft.type === 'expense' ? draft.parts : 1;
  if (!Number.isInteger(n) || n < 1 || n > 24) return { error: 'Informe entre 1 e 24 parcelas.' };
  if (n > 1 && !['total','unit'].includes(draft.amountMode)) return { error: 'Indique se o valor informado é o total ou o valor de cada parcela.' };
  const amounts = split(draft.amount, n, n > 1 && draft.amountMode === 'total');
  if (!amounts) return { error: 'O valor não pode ser dividido em parcelas válidas.' };
  const rows = amounts.map((amount, i) => ({
    id: draft.id + ':' + (i + 1), type: draft.type, accountId: origin.id, toAccountId: null, categoryId: cat.id,
    amount, date: i === 0 ? draft.date : shift(draft.date,i),
    note: String(draft.note || cat.name).slice(0,60),
    ...(n > 1 ? { installment: { group: draft.id, index: i + 1, total: n } } : {}),
  }));
  return { rows, total: amounts.reduce((sum, a) => sum + a, 0) };
}
  return {split,plan,apply,assistantRows};
})());
