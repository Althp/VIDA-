'use strict';
// Pure shared commands for the operational forms. V4 saves the result via its
// existing persistence; V5 prepares the same commands for a reviewed commit.
globalThis.VidaOperationalPlan=Object.freeze((()=>{
  const clone=x=>JSON.parse(JSON.stringify(x));
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const collections=['accounts','categories','transactions','events','tasks','goals','rules','transactionTemplates','chat','accountClosings','bills'];
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const integer=Number.isSafeInteger;
  const nonempty=v=>typeof v==='string'&&v.trim().length>0;
  const command=(collection,action,id,record)=>({collection,action,id,...(record?{record:clone(record)}:{})});
  const find=(db,key,id)=>{need(collections.includes(key),'Coleção inválida');return db[key].find(r=>r.id===id)};
  function upsert(db,collection,id,fields,{edit=false}={}){
    need(nonempty(id)&&fields&&typeof fields==='object'&&!Array.isArray(fields),'Registro inválido');
    const old=find(db,collection,id);
    need(edit?old:!old,edit?'Registro não encontrado':'ID já existente');
    need(!Object.prototype.hasOwnProperty.call(fields,'id')||fields.id===id,'ID não pode ser alterado');
    return [command(collection,edit?'edit':'create',id,{...(old||{}),...clone(fields),id})];
  }
  function remove(db,collection,id){
    const old=find(db,collection,id);need(old,'Registro não encontrado');
    if(collection==='accounts'){
      need(db.accounts.length>1,'Mantenha pelo menos uma conta');
      need(!db.transactions.some(t=>t.accountId===id||t.toAccountId===id)&&!['rules','transactionTemplates','accountClosings','bills'].some(k=>(db[k]||[]).some(r=>r.accountId===id)),'Conta vinculada a outros registros');
    }
    if(collection==='categories'){
      need(db.categories.filter(r=>r.type===old.type).length>1,'Mantenha pelo menos uma categoria deste tipo');
      need(!['transactions','rules','transactionTemplates'].some(k=>db[k].some(r=>r.categoryId===id)),'Categoria em uso');
    }
    return [command(collection,'delete',id)];
  }
  const settingKeys=new Set(['name','theme','notifications','haptics','onboarded']);
  function validSetting(k,v){return v===undefined||k==='name'&&typeof v==='string'||k==='theme'&&['auto','light','dark'].includes(v)||['notifications','haptics','onboarded'].includes(k)&&typeof v==='boolean'}
  function settings(db,patch){
    need(patch&&Object.keys(patch).every(k=>settingKeys.has(k)&&validSetting(k,patch[k])),'Configuração inválida');
    return [{collection:'settings',action:'edit',id:'settings',record:{...clone(db.settings),...clone(patch)}}];
  }
  function apply(db,commands){
    const next=clone(db),seen=new Set();
    need(Array.isArray(commands)&&commands.length>0,'Nenhuma alteração');
    for(const c of commands){
      if(c.collection==='settings'){
        need(c.action==='edit'&&c.id==='settings'&&c.record&&typeof c.record==='object'&&!Array.isArray(c.record)&&!seen.has('settings'),'Configuração inválida');
        seen.add('settings');
        for(const k of new Set([...Object.keys(db.settings),...Object.keys(c.record)])){
          if(JSON.stringify(db.settings[k])===JSON.stringify(c.record[k]))continue;
          need(settingKeys.has(k)&&validSetting(k,c.record[k]),'Configuração protegida');
        }
        next.settings=clone(c.record);continue;
      }
      need(collections.includes(c.collection)&&nonempty(c.id),'Comando inválido');
      const key=JSON.stringify([c.collection,c.id]);need(!seen.has(key),'Registro repetido na operação');seen.add(key);
      const rows=next[c.collection],i=rows.findIndex(r=>r.id===c.id);
      if(c.action==='create'){need(i<0&&c.record?.id===c.id,'ID inválido ou duplicado');rows.push(clone(c.record))}
      else if(c.action==='edit'){need(i>=0&&c.record?.id===c.id,'Registro ausente ou ID alterado');rows[i]=clone(c.record)}
      else if(c.action==='delete'){need(i>=0,'Registro ausente');rows.splice(i,1)}
      else throw Error('Ação inválida');
    }
    return next;
  }
  function closing(db,day,entries,{today,now}){
    need(date(day)&&day<=today,'Escolha uma data válida até hoje');
    need(entries.length===db.accounts.length&&new Set(entries.map(e=>e.accountId)).size===db.accounts.length&&db.accounts.every(a=>entries.some(e=>e.accountId===a.id)),'Informe saldo de todas as contas');
    return entries.flatMap(({accountId,balance})=>{
      need(integer(balance),'Saldo inválido');const id='close:'+day+':'+accountId,old=find(db,'accountClosings',id);
      return upsert(db,'accountClosings',id,{date:day,accountId,balance,updatedAt:now,...(!old?{createdAt:now}:{})},{edit:!!old});
    });
  }
  function recurring(db,today,{uid,now=Date.now,deterministic=false}={}){
    need(date(today),'Data inválida');const mk=today.slice(0,7),[year,month]=mk.split('-').map(Number),last=new Date(Date.UTC(year,month,0)).getUTCDate();
    const commands=[],ids=new Set(db.transactions.map(t=>t.id));
    for(const r of db.rules){
      if(r.schedule?.version===1||!r.active||!db.accounts.some(a=>a.id===r.accountId)||!integer(Number(r.amount))||Number(r.amount)<=0)continue;
      const day=Math.min(Math.max(1,Math.trunc(Number(r.day)||1)),last),when=mk+'-'+String(day).padStart(2,'0');
      if(when>today||db.transactions.some(t=>t.ruleId===r.id&&t.date?.slice(0,7)===mk))continue;
      const id=deterministic?'occurrence:'+JSON.stringify([r.id,mk]):uid();
      need(!ids.has(id),'ID de recorrência já utilizado');ids.add(id);
      // V5 must not silently re-create a deliberately deleted occurrence.
      if(deterministic&&Object.prototype.hasOwnProperty.call(db.meta?.sync?.tombstones?.transactions||{},id))continue;
      commands.push(command('transactions','create',id,{id,type:r.type==='income'?'income':'expense',amount:Number(r.amount),categoryId:r.categoryId||null,accountId:r.accountId,date:when,note:r.description||'Recorrente',ruleId:r.id,createdAt:deterministic?Date.parse(when+'T12:00:00Z'):now()}));
    }
    return commands;
  }
  function taskToggle(db,id,now){const old=find(db,'tasks',id);need(old,'Tarefa não encontrada');return upsert(db,'tasks',id,{done:!old.done,doneAt:!old.done?now:null},{edit:true})}
  function deposit(db,id,cents,sign){const g=find(db,'goals',id);need(g&&integer(cents)&&cents>0&&[1,-1].includes(sign)&&integer(g.saved)&&g.saved>=0,'Valor inválido');need(sign>0||g.saved>0,'Meta sem valor guardado');const saved=Math.max(0,g.saved+sign*cents);need(integer(saved),'Valor fora da faixa');return upsert(db,'goals',id,{saved},{edit:true})}
  function assistantUndo(db,msgId){
    const msg=find(db,'chat',msgId),a=msg?.action;need(a&&!a.undone,'Ação já desfeita ou ausente');
    const cmds=[],del=(key,id)=>{if(find(db,key,id)){if(key==='transactions')need(!db.transactions.some(t=>(t.id===id&&t.refundOf)||t.refundOf===id),'Gerencie a devolução vinculada em Finanças antes de desfazer.');cmds.push(...remove(db,key,id))}};
    const restore=t=>{if(t&&!find(db,'transactions',t.id))cmds.push(...upsert(db,'transactions',t.id,t))};
    switch(a.entity){
      case 'transaction':del('transactions',a.entityId);break;
      case 'transaction-group':for(const id of new Set(a.txIds||[]))del('transactions',id);break;
      case 'restore-transaction':restore(a.tx);break;
      case 'restore-transactions':for(const t of a.txs||[])restore(t);break;
      case 'event':del('events',a.entityId);break;
      case 'task':del('tasks',a.entityId);break;
      case 'goal':del('goals',a.entityId);break;
      case 'budget':if(find(db,'categories',a.categoryId))cmds.push(...upsert(db,'categories',a.categoryId,{budget:a.prevBudget||0},{edit:true}));break;
      case 'rule':del('rules',a.entityId);for(const id of new Set(a.txIds||[]))del('transactions',id);break;
      default:throw Error('Ação do Assessor não reconhecida');
    }
    cmds.push(...upsert(db,'chat',msgId,{action:{...clone(a),undone:true}},{edit:true}));
    return cmds;
  }
  function ruleAndOccurrences(db,id,fields,{edit=false,today,uid,deterministic=false,now=Date.now}){
    const commands=upsert(db,'rules',id,fields,{edit});
    return [...commands,...recurring(apply(db,commands),today,{uid,deterministic,now})];
  }
  return {upsert,remove,apply,closing,recurring,taskToggle,deposit,assistantUndo,ruleAndOccurrences,settings};
})());

// Extended V4 schedules are stored on existing rules; active:false keeps old
// V4 clients from accidentally materializing a weekly rule as monthly.
globalThis.VidaRecurringV4=Object.freeze((()=>{
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const add=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
  const monthly=(mk,day)=>mk+'-'+String(Math.min(day,new Date(Date.UTC(+mk.slice(0,4),+mk.slice(5,7),0)).getUTCDate())).padStart(2,'0');
  const config=r=>r.schedule?.version===1?r.schedule:null;
  const enabled=r=>config(r)?r.schedule.enabled===true:r.active===true;
  function dates(r,from,to){
    if(!enabled(r)||!validDate(from)||!validDate(to)||from>to)return [];
    const s=config(r),out=[];
    if(s&&(!validDate(s.start)||!['weekly','fortnightly','monthly','annual'].includes(s.frequency)||s.end&&(!validDate(s.end)||s.end<s.start)))return [];
    const start=s&&s.start>from?s.start:from,end=s?.end&&s.end<to?s.end:to;
    if(start>end)return [];
    if(s&&['weekly','fortnightly'].includes(s.frequency)){
      const step=s.frequency==='weekly'?7:14;
      const delta=Math.round((Date.parse(start)-Date.parse(s.start))/86400000);
      for(let d=add(s.start,Math.max(0,Math.ceil(delta/step))*step);d<=end;d=add(d,step))out.push(d);
    }else{
      const day=s?+s.start.slice(8):Math.max(1,Math.min(31,Math.trunc(Number(r.day)||1)));
      for(let n=+start.slice(0,4)*12+ +start.slice(5,7)-1,e=+end.slice(0,4)*12+ +end.slice(5,7)-1;n<=e;n++){
        const mk=String(Math.floor(n/12)).padStart(4,'0')+'-'+String(n%12+1).padStart(2,'0');
        if(s?.frequency==='annual'&&mk.slice(5)!==s.start.slice(5,7))continue;
        const d=monthly(mk,day);if(d>=start&&d<=end)out.push(d);
      }
    }
    return out;
  }
  const occurrenceId=(r,d)=>'v4-occurrence:'+JSON.stringify([r.id,d]);
  function status(db,r,d,today){
    const rows=db.transactions.filter(t=>t.ruleId===r.id&&(config(r)?t.occurrenceDate===d:!t.occurrenceDate&&t.date?.slice(0,7)===d.slice(0,7)));
    const paid=rows.reduce((n,t)=>n+(t.type===r.type&&Number.isSafeInteger(t.amount)&&t.amount>0?t.amount:0),0);
    const expected=rows.find(t=>Number.isSafeInteger(t.occurrenceExpected)&&t.occurrenceExpected>0)?.occurrenceExpected??Number(r.amount);
    const planned=rows.find(t=>Number.isSafeInteger(t.occurrencePlanned)&&t.occurrencePlanned>0)?.occurrencePlanned??Number(r.amount);
    const remaining=Math.max(0,expected-paid);
    return {rows,paid,expected,planned,remaining,state:paid>expected?'excess':remaining===0?'paid':paid>0?'partial':d<today?'overdue':'pending'};
  }
  function pay(db,r,d,{amount,expected,date,today,id,allowDuplicate=false}){
    if(!config(r)||!dates(r,d,d).includes(d)||!validDate(date)||date>today||!db.accounts.some(a=>a.id===r.accountId)||!db.categories.some(c=>c.id===r.categoryId&&c.type===r.type))throw Error('Recorrência, conta, categoria ou data inválida');
    const st=status(db,r,d,today);
    if(st.rows.length)expected=st.expected;else if(!r.schedule.variable)expected=r.amount;
    if(!Number.isSafeInteger(expected)||expected<=0||!Number.isSafeInteger(amount)||amount<=0||amount>expected-st.paid)throw Error('Valor excede a pendência ou é inválido');
    if(!allowDuplicate&&db.transactions.some(t=>t.type===r.type&&t.accountId===r.accountId&&t.categoryId===r.categoryId&&t.date===date&&t.amount===amount&&((t.ruleId===r.id&&t.occurrenceDate===d)||fingerprint(t)===fingerprint({type:r.type,accountId:r.accountId,categoryId:r.categoryId,date,amount,note:r.description}))))throw Error('Possível duplicidade; revise antes de confirmar novamente');
    if(db.transactions.some(t=>t.id===id)||db.meta?.sync?.tombstones?.transactions?.[id])throw Error('Identificador já utilizado');
    return VidaOperationalPlan.upsert(db,'transactions',id,{type:r.type,amount,categoryId:r.categoryId,accountId:r.accountId,toAccountId:null,date,note:r.description||'Recorrência',ruleId:r.id,occurrenceDate:d,occurrenceExpected:expected,occurrencePlanned:st.planned,createdAt:Date.now()});
  }
  function automatic(db,today){
    const commands=[];
    for(const r of db.rules){
      const s=config(r);
      if(!s||!enabled(r)||s.mode!=='auto'||s.variable||!validDate(s.start)||!db.accounts.some(a=>a.id===r.accountId)||!db.categories.some(c=>c.id===r.categoryId&&c.type===r.type)||!Number.isSafeInteger(r.amount)||r.amount<=0)continue;
      // Do not backfill historical months without a review. Older dues stay visible.
      for(const d of dates(r,today.slice(0,7)+'-01',today)){
        const id=occurrenceId(r,d),st=status(db,r,d,today);
        if(st.rows.length||db.meta?.sync?.tombstones?.transactions?.[id]||db.transactions.some(t=>t.id===id||fingerprint(t)===fingerprint({type:r.type,accountId:r.accountId,categoryId:r.categoryId,date:d,amount:r.amount,note:r.description||'Recorrência'})))continue;
        commands.push(...VidaOperationalPlan.upsert(db,'transactions',id,{type:r.type,amount:r.amount,categoryId:r.categoryId,accountId:r.accountId,toAccountId:null,date:d,note:r.description||'Recorrência',ruleId:r.id,occurrenceDate:d,occurrenceExpected:r.amount,occurrencePlanned:r.amount,createdAt:Date.parse(d+'T12:00:00Z')}));
      }
    }
    return commands;
  }
  const fingerprint=t=>JSON.stringify([t.type,t.accountId,t.categoryId,t.date,t.amount,String(t.note||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ')]);
  function duplicates(rows){const groups=new Map();for(const t of rows){if(!['expense','income'].includes(t.type))continue;const k=fingerprint(t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)}return [...groups.values()].filter(g=>g.length>1)}
  function suggestions(db){const groups=new Map();const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
    for(const t of db.transactions){if(t.ruleId||t.installment||!['expense','income'].includes(t.type)||!norm(t.note)||!validDate(t.date)||!Number.isSafeInteger(t.amount)||t.amount<=0)continue;const k=JSON.stringify([t.type,t.accountId,t.categoryId,norm(t.note)]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)}
    return [...groups.values()].filter(g=>new Set(g.map(t=>t.date.slice(0,7))).size>=2&&!db.rules.some(r=>norm(r.description)===norm(g[0].note)&&r.type===g[0].type&&r.accountId===g[0].accountId)).map(g=>g.sort((a,b)=>b.date.localeCompare(a.date))[0]).slice(0,12);
  }
  return {config,enabled,dates,status,pay,automatic,fingerprint,duplicates,suggestions,occurrenceId};
})());

// Pure V4 ledger: use complete history, independent of visible rows.
// Same-day ordering is recorded order, not bank time.
// V4: contas avulsas (a pagar/receber) ficam em coleção própria, sincronizada
// e independente de transações/saldos. "Baixa" altera apenas o estado da conta.
globalThis.VidaBillV4=Object.freeze((()=>{
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const kinds=['payable','receivable'], statuses=['pending','settled','cancelled'];
  function validate(db,fields,id){
    const description=typeof fields.description==='string'?fields.description.trim():'';
    need(description.length>=1&&description.length<=80,'Informe uma descrição de até 80 caracteres');
    need(kinds.includes(fields.kind),'Escolha conta a pagar ou a receber');
    need(validDate(fields.dueDate),'Informe um vencimento válido');
    need(Number.isSafeInteger(fields.amount)&&fields.amount>0,'Informe um valor maior que zero');
    need(!!(fields.accountId&&db.accounts.some(a=>a.id===fields.accountId)),'Escolha uma conta existente');
    need(statuses.includes(fields.status),'Situação inválida');
    if(fields.status==='settled')need(validDate(fields.settledDate),'Informe a data da baixa');
    return {description,kind:fields.kind,amount:fields.amount,dueDate:fields.dueDate,accountId:fields.accountId,status:fields.status,settledDate:fields.status==='settled'?fields.settledDate:null};
  }
  function requireId(db,id){
    need(typeof id==='string'&&id.length>0,'ID de conta avulsa inválido');
    need(!db.bills.some(b=>b.id===id),'ID de conta avulsa já utilizado');
  }
  function create(db,id,fields,now=Date.now()){
    requireId(db,id);
    const clean=validate(db,fields,id);
    return VidaOperationalPlan.upsert(db,'bills',id,{...clean,createdAt:now,updatedAt:now});
  }
  function edit(db,id,fields,now=Date.now()){
    const old=db.bills.find(b=>b.id===id);need(old,'Conta avulsa não encontrada');
    const clean=validate(db,fields,id);
    need(!['settled','cancelled'].includes(old.status)||clean.kind===old.kind,'Reabra ou cancele antes de mudar o tipo de uma conta encerrada');
    return VidaOperationalPlan.upsert(db,'bills',id,{...old,...clean,createdAt:old.createdAt||now,updatedAt:now},{edit:true});
  }
  function settle(db,id,date,now=Date.now()){
    const old=db.bills.find(b=>b.id===id);need(old,'Conta avulsa não encontrada');
    need(old.status==='pending','Somente contas pendentes podem ser baixadas');
    need(validDate(date),'Informe uma data de baixa válida');
    return VidaOperationalPlan.upsert(db,'bills',id,{status:'settled',settledDate:date,updatedAt:now},{edit:true});
  }
  function cancel(db,id,now=Date.now()){
    const old=db.bills.find(b=>b.id===id);need(old,'Conta avulsa não encontrada');
    need(old.status==='pending','Somente contas pendentes podem ser canceladas');
    return VidaOperationalPlan.upsert(db,'bills',id,{status:'cancelled',settledDate:null,updatedAt:now},{edit:true});
  }
  function reopen(db,id,now=Date.now()){
    const old=db.bills.find(b=>b.id===id);need(old,'Conta avulsa não encontrada');
    return VidaOperationalPlan.upsert(db,'bills',id,{status:'pending',settledDate:null,updatedAt:now},{edit:true});
  }
  function summary(db,asOf=todayISO()){
    const rows=(db.bills||[]).filter(b=>b&&b.status==='pending'&&kinds.includes(b.kind)&&Number.isSafeInteger(b.amount)&&b.amount>0);
    const open=rows.filter(b=>b.dueDate>=asOf), late=rows.filter(b=>b.dueDate<asOf);
    const sum=list=>list.reduce((acc,b)=>{acc[b.kind]+=b.amount;return acc},{payable:0,receivable:0});
    return {open:sum(open),late:sum(late),pending:rows.length,openCount:open.length,lateCount:late.length};
  }
  return {create,edit,settle,cancel,reopen,summary,kinds,statuses};
})());

globalThis.VidaLedgerV4=Object.freeze((()=>{
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const addDay=(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10);
  const chronological=(a,b)=>String(a.date).localeCompare(String(b.date))||(Number(a.createdAt)||0)-(Number(b.createdAt)||0)||String(a.id).localeCompare(String(b.id));
  function calculate(db,requested,accountId=''){
    const all=db.accounts,accounts=all.filter(a=>!accountId||a.id===accountId);
    const known=new Set(all.map(a=>a.id)),selected=new Set(accounts.map(a=>a.id));
    const balances=new Map(accounts.map(a=>[a.id,Number(a.initial??0)]));
    let invalid=accounts.some(a=>!Number.isSafeInteger(balances.get(a.id)))||selected.size!==accounts.length||!accounts.length;
    const seen=new Set(),rows=[];
    for(const t of db.transactions){
      if(accountId&&t.accountId!==accountId&&t.toAccountId!==accountId)continue;
      const amount=Number(t.amount),ok=t.id&&!seen.has(t.id)&&validDate(t.date)&&Number.isSafeInteger(amount)&&amount>0&&['expense','income','transfer'].includes(t.type)&&known.has(t.accountId)&&(t.type!=='transfer'||known.has(t.toAccountId)&&t.accountId!==t.toAccountId);
      if(!ok){invalid=true;continue;}
      seen.add(t.id);rows.push(t);
    }
    rows.sort(chronological);
    const dates=[...new Set(requested.filter(validDate))].sort(),daily=new Map(),after=new Map();
    const closing=new Map(),badClosing=new Set();
    for(const c of db.accountClosings||[]){
      if(!selected.has(c.accountId)||!validDate(c.date)||!Number.isSafeInteger(Number(c.balance)))continue;
      const k=JSON.stringify([c.date,c.accountId]);if(closing.has(k))badClosing.add(k);else closing.set(k,Number(c.balance));
    }
    function snapshot(date){
      let cash=0,credit=0,net=0;
      const details=accounts.map(a=>{const balance=balances.get(a.id);net+=balance;if(a.type==='credit')credit+=balance;else cash+=balance;
        const k=JSON.stringify([date,a.id]),actual=badClosing.has(k)?null:closing.get(k)??null;
        return {id:a.id,name:a.name,type:a.type,balance,actual,diff:actual===null?null:actual-balance};});
      const valid=!invalid&&[cash,credit,net,...details.map(a=>a.balance)].every(Number.isSafeInteger);
      const recorded=details.filter(a=>a.actual!==null).length;
      return {cash,credit,net,details,valid,recorded,status:!valid?'invalid':recorded===0?'pending':details.some(a=>a.diff!==null&&a.diff!==0)?'mismatch':recorded<details.length?'partial':'matched'};
    }
    function apply(t){const n=Number(t.amount);
      const applyTo=(id,delta)=>{if(balances.has(id)){const v=balances.get(id)+delta;if(!Number.isSafeInteger(v))invalid=true;balances.set(id,v);}};
      if(t.type==='income')applyTo(t.accountId,n);else if(t.type==='expense')applyTo(t.accountId,-n);else {applyTo(t.accountId,-n);applyTo(t.toAccountId,n);}
      after.set(t.id,{valid:!invalid,accounts:[...new Set([t.accountId,...(t.type==='transfer'?[t.toAccountId]:[])])].filter(id=>selected.has(id)).map(id=>({id,balance:balances.get(id)}))});
    }
    let i=0;
    for(const date of dates){while(i<rows.length&&rows[i].date<=date)apply(rows[i++]);daily.set(date,snapshot(date));}
    if(invalid)for(const value of after.values())value.valid=false;
    return {daily,after,valid:!invalid,accounts};
  }
  function closingCommands(db,date,today,entries,now=Date.now()){
    if(!validDate(date)||!validDate(today)||date>today||!Array.isArray(entries)||!entries.length||new Set(entries.map(x=>x.accountId)).size!==entries.length)throw Error('Conferência inválida');
    return entries.flatMap(({accountId,balance})=>{
      if(!db.accounts.some(a=>a.id===accountId)||!Number.isSafeInteger(balance))throw Error('Conta ou saldo inválido');
      const id='close:'+date+':'+accountId;
      const matches=db.accountClosings.filter(c=>c.date===date&&c.accountId===accountId);
      if(matches.length>1||matches.length===1&&matches[0].id!==id)throw Error('Fechamento ambíguo; revise antes de alterar');
      return VidaOperationalPlan.upsert(db,'accountClosings',id,{date,accountId,balance,updatedAt:now,...(!matches.length?{createdAt:now}:{})},{edit:!!matches.length});
    });
  }
  return {calculate,closingCommands,addDay,chronological};
})());

// V4: revisão explícita de lançamentos simples, sem alterar seus vínculos ou valores.
globalThis.VidaBulkEditV4=Object.freeze((()=>{
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const unique=(rows,id)=>{const found=rows.filter(r=>r.id===id);return found.length===1?found[0]:null};
  function eligible(db,t){
    if(!t||typeof t.id!=='string'||!t.id||!['expense','income'].includes(t.type)||t.installment||t.ruleId||t.occurrenceDate||t.toAccountId||t.refundOf||db.transactions.some(r=>r.refundOf===t.id)||!Number.isSafeInteger(t.amount)||t.amount<=0||!validDate(t.date))return false;
    if(Object.keys(t).some(k=>/^(occurrence|invoice|cardPayment|paymentId|recurrence|transferId)/i.test(k)&&t[k]!=null))return false;
    const a=unique(db.accounts,t.accountId),c=unique(db.categories,t.categoryId);
    return !!a&&a.type!=='credit'&&c?.type===t.type&&!!unique(db.transactions,t.id);
  }
  function plan(db,snapshots,patch){
    need(Array.isArray(snapshots)&&snapshots.length>=1&&snapshots.length<=100,'Selecione de 1 a 100 lançamentos');
    need(new Set(snapshots.map(t=>t.id)).size===snapshots.length,'Seleção duplicada');
    const keys=Object.keys(patch||{});
    need(keys.length&&keys.every(k=>['accountId','categoryId','date'].includes(k)),'Escolha conta, categoria ou data');
    if(keys.includes('date'))need(validDate(patch.date),'Data inválida');
    if(keys.includes('accountId')){const a=unique(db.accounts,patch.accountId);need(a&&a.type!=='credit','Escolha uma conta sem cartão de crédito');}
    const commands=[];
    for(const snapshot of snapshots){
      const old=unique(db.transactions,snapshot.id);
      need(eligible(db,old)&&JSON.stringify(old)===JSON.stringify(snapshot),'Lançamento alterado ou protegido. Reabra a edição em lote.');
      if(keys.includes('categoryId'))need(unique(db.categories,patch.categoryId)?.type===old.type,'Categoria incompatível com o tipo de lançamento');
      const record={...old,...patch};
      if(keys.some(k=>old[k]!==record[k]))commands.push({collection:'transactions',action:'edit',id:old.id,record});
    }
    need(commands.length,'Nenhuma alteração nos lançamentos selecionados');
    return commands;
  }
  return {eligible,plan};
})());

// P25.2: parcelas já registradas no V4; não infere pagamentos, faturas ou parcelas ausentes.
globalThis.VidaInstallmentsReportV4=Object.freeze((()=>{
  const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const add=(a,b)=>{if(!Number.isSafeInteger(a+b))throw Error('Total de parcelas fora do limite seguro');return a+b;};
  const totals=()=>({expense:0,income:0,creditExpense:0,otherExpense:0,count:0});
  function accumulate(target,t,a){
    target[t.type]=add(target[t.type],t.amount);target.count++;
    if(t.type==='expense'){const key=a.type==='credit'?'creditExpense':'otherExpense';target[key]=add(target[key],t.amount);}
  }
  function report(db,today,accountId=''){
    if(!validDate(today))throw Error('Data de referência inválida');
    const accounts=new Map(),ids=new Map(),slots=new Map();
    for(const a of db.accounts){if(accounts.has(a.id))accounts.set(a.id,null);else accounts.set(a.id,a);}
    if(accountId&&!accounts.get(accountId))throw Error('Conta não encontrada');
    for(const t of db.transactions){
      ids.set(t.id,(ids.get(t.id)||0)+1);
      if(t.installment?.group&&Number.isInteger(t.installment.index)){
        const key=JSON.stringify([t.installment.group,t.installment.index]);slots.set(key,(slots.get(key)||0)+1);
      }
    }
    const summary=totals(),months=new Map(),rows=[];let excluded=0;
    for(const t of db.transactions){
      if(!t.installment||accountId&&t.accountId!==accountId||validDate(t.date)&&t.date<=today)continue;
      const i=t.installment,a=accounts.get(t.accountId),slot=JSON.stringify([i.group,i.index]);
      if(!validDate(t.date)||typeof t.id!=='string'||!t.id||ids.get(t.id)!==1||!a||
          !['expense','income'].includes(t.type)||!Number.isSafeInteger(t.amount)||t.amount<=0||
          typeof i.group!=='string'||!i.group||!Number.isInteger(i.index)||!Number.isInteger(i.total)||i.total<2||i.index<1||i.index>i.total||
          slots.get(slot)!==1||t.ruleId||t.occurrenceDate||t.toAccountId){excluded++;continue;}
      const month=t.date.slice(0,7);
      if(!months.has(month))months.set(month,{month,...totals()});
      accumulate(summary,t,a);accumulate(months.get(month),t,a);
      rows.push({...t,installment:{...i}});
    }
    return {today,accountId,summary,months:[...months.values()].sort((a,b)=>a.month.localeCompare(b.month)),rows:rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)),excluded};
  }
  return {report};
})());

// P25.1 V4: um crédito de devolução por despesa simples, sem alterar o débito original.
// ID determinístico evita duas cópias do mesmo vínculo no merge V4.
globalThis.VidaRefundV4=Object.freeze((()=>{
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
  const unique=(rows,id)=>{const matches=rows.filter(t=>t.id===id);return matches.length===1?matches[0]:null;};
  const idFor=id=>'refund:'+id;
  const linked=(db,id)=>db.transactions.filter(t=>t.refundOf===id);
  function eligible(db,t,today){
    if(!t||typeof t.id!=='string'||!t.id||!unique(db.transactions,t.id)||t.type!=='expense'||t.refundOf||t.installment||t.ruleId||t.occurrenceDate||t.toAccountId||!Number.isSafeInteger(t.amount)||t.amount<=0||!date(t.date)||t.date>today)return false;
    if(Object.keys(t).some(k=>/^(occurrence|invoice|cardPayment|paymentId|recurrence|transferId)/i.test(k)&&t[k]!=null))return false;
    const a=unique(db.accounts,t.accountId),c=unique(db.categories,t.categoryId);
    return !!a&&a.type!=='credit'&&c?.type==='expense';
  }
  function plan(db,source,draft,{today,existing=null,now=Date.now()}){
    const original=unique(db.transactions,source?.id);
    need(eligible(db,original,today)&&JSON.stringify(original)===JSON.stringify(source),'Despesa original alterada ou protegida. Reabra o lançamento.');
    const rows=linked(db,original.id),id=idFor(original.id),live=unique(db.transactions,id);
    need(existing?rows.length===1&&live&&live.refundOf===original.id&&live.type==='income'&&!live.installment&&!live.ruleId&&!live.occurrenceDate&&!live.toAccountId&&JSON.stringify(live)===JSON.stringify(existing):rows.length===0&&!db.transactions.some(t=>t.id===id),'Já existe devolução ou o vínculo foi alterado.');
    need(Number.isSafeInteger(draft.amount)&&draft.amount>0&&draft.amount<=original.amount,'Valor deve ser maior que zero e não superar a despesa original.');
    need(date(draft.date)&&draft.date>=original.date&&draft.date<=today,'Informe a data efetiva da devolução entre a despesa e hoje.');
    need(unique(db.categories,draft.categoryId)?.type==='income','Escolha uma categoria de receita válida.');
    const record={...(live||{}),id,type:'income',accountId:original.accountId,toAccountId:null,categoryId:draft.categoryId,date:draft.date,amount:draft.amount,
      note:String(draft.note||('Reembolso: '+(original.note||'Despesa'))).slice(0,60),refundOf:original.id,createdAt:live?.createdAt??now};
    return [{collection:'transactions',action:existing?'edit':'create',id,record}];
  }
  function remove(db,snapshot){
    const current=unique(db.transactions,snapshot?.id);
    need(current&&typeof current.refundOf==='string'&&current.refundOf&&JSON.stringify(current)===JSON.stringify(snapshot),'Devolução alterada ou não encontrada. Reabra o lançamento.');
    return [{collection:'transactions',action:'delete',id:current.id}];
  }
  function invalidIds(db,today){
    const invalid=new Set(),byId=new Map(),bySource=new Map(),accounts=new Map(),categories=new Map();
    for(const t of db.transactions){byId.set(t.id,byId.has(t.id)?null:t);if(t.refundOf)bySource.set(t.refundOf,(bySource.get(t.refundOf)||0)+1);}
    for(const a of db.accounts)accounts.set(a.id,accounts.has(a.id)?null:a);
    for(const c of db.categories)categories.set(c.id,categories.has(c.id)?null:c);
    for(const t of db.transactions){if(!t.refundOf)continue;
      const original=byId.get(t.refundOf);
      if(!original||byId.get(t.id)!==t||bySource.get(t.refundOf)!==1||t.id!==idFor(t.refundOf)||
        original.type!=='expense'||original.refundOf||original.installment||original.ruleId||original.occurrenceDate||
        t.type!=='income'||t.installment||t.ruleId||t.occurrenceDate||t.toAccountId||t.accountId!==original.accountId||!accounts.get(t.accountId)||accounts.get(t.accountId).type==='credit'||
        categories.get(t.categoryId)?.type!=='income'||categories.get(original.categoryId)?.type!=='expense'||
        !Number.isSafeInteger(t.amount)||t.amount<=0||!Number.isSafeInteger(original.amount)||t.amount>original.amount||
        !date(t.date)||!date(original.date)||t.date<original.date||t.date>today)invalid.add(t.id);
    }
    return invalid;
  }
  return {eligible,linked,idFor,plan,remove,invalidIds};
})());
