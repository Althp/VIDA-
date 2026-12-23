// V5 guard for rules/templates/closures and operational forms not covered by
// invoice validation. Existing legacy anomalies remain readable; only newly
// introduced violations are blocked. No automatic repairs.
const money=Number.isSafeInteger;
const civil=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text=v=>typeof v==='string'&&v.trim().length>0;
const time=v=>v==null||v===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const types=['income','expense'];
function violations(db){
  const issues=new Map(),add=(k,r,reason,value)=>issues.set(JSON.stringify([k,r.id,reason,value??null]),k+': '+reason);
  const accounts=new Map(db.accounts.map(a=>[a.id,a])),categories=new Map(db.categories.map(c=>[c.id,c]));
  for(const a of db.accounts)if(!text(a.name)||!money(a.initial??0))add('accounts',a,'nome ou saldo inicial inválido');
  if(!db.accounts.length)add('accounts',{id:'all'},'mantenha ao menos uma conta');
  for(const c of db.categories)if(!text(c.name)||!types.includes(c.type)||!money(c.budget??0)||(c.budget??0)<0)add('categories',c,'categoria ou orçamento inválido');
  for(const r of db.bills||[]){
    if(!accounts.has(r.accountId))add('bills',r,'conta vinculada ausente',r.accountId);
    if(!text(r.description)||!['payable','receivable'].includes(r.kind)||!money(r.amount)||r.amount<=0||!civil(r.dueDate)||!['pending','settled','cancelled'].includes(r.status)||(r.status==='settled'&&!civil(r.settledDate)))
      add('bills',r,'conta avulsa inválida');
  }
  for(const key of ['rules','transactionTemplates','accountClosings'])for(const r of db[key]){
    if(!accounts.has(r.accountId))add(key,r,'conta vinculada ausente',r.accountId);
    if(key==='accountClosings'){
      if(!civil(r.date)||!money(r.balance))add(key,r,'data ou saldo de fechamento inválido');
    }else{
      if(!types.includes(r.type)||!money(r.amount)||r.amount<=0)add(key,r,'tipo ou valor inválido');
      if(r.categoryId&&categories.get(r.categoryId)?.type!==r.type)add(key,r,'categoria vinculada ausente ou incompatível',r.categoryId);
      if(key==='rules'&&(!Number.isInteger(r.day)||r.day<1||r.day>31||typeof r.active!=='boolean'))add(key,r,'dia ou estado da recorrência inválido');
    }
  }
  for(const r of db.goals)if(!text(r.name)||!money(r.target)||r.target<=0||!money(r.saved)||r.saved<0||(r.deadline&&!civil(r.deadline)))add('goals',r,'meta, valor ou prazo inválido');
  for(const r of db.tasks)if(!text(r.title)||(r.due&&!civil(r.due))||!time(r.time)||(r.priority!=null&&!['low','med','high'].includes(r.priority)))add('tasks',r,'tarefa, data ou hora inválida');
  for(const r of db.events)if(!text(r.title)||!civil(r.date)||!time(r.start)||!time(r.end)||(r.start&&r.end&&r.end<r.start))add('events',r,'evento ou horário inválido');
  for(const t of db.transactions)if(t.categoryId&&types.includes(t.type)&&categories.get(t.categoryId)?.type!==t.type)add('transactions',t,'categoria incompatível',t.categoryId);
  // Repeated historical rows remain untouched. Prevent an additional
  // duplicate occurrence or closing, including when a merge introduces it.
  const duplicates=(rows,key,label)=>{
    const counts=new Map();for(const r of rows){const k=key(r);if(k!==null)counts.set(k,(counts.get(k)||0)+1)}
    for(const [k,n] of counts)for(let i=2;i<=n;i++)add(label,{id:k},'duplicação',i);
  };
  duplicates(db.accountClosings,r=>JSON.stringify([r.accountId,r.date]),'accountClosings');
  duplicates(db.transactions,r=>r.ruleId?JSON.stringify([r.ruleId,r.date?.slice(0,7)]):null,'recurring');
  return issues;
}
export function assertOperationalTransition(before,after){
  const previous=violations(before),next=violations(after);
  for(const [key,message] of next)if(!previous.has(key))throw Error(message);
  for(const type of types)if(before.categories.some(c=>c.type===type)&&!after.categories.some(c=>c.type===type))throw Error('Mantenha pelo menos uma categoria de '+type);
  return true;
}
