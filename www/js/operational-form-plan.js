'use strict';
// Pure shared commands for the operational forms. V4 saves the result via its
// existing persistence; V5 prepares the same commands for a reviewed commit.
globalThis.VidaOperationalPlan=Object.freeze((()=>{
  const clone=x=>JSON.parse(JSON.stringify(x));
  const need=(ok,msg)=>{if(!ok)throw Error(msg)};
  const collections=['accounts','categories','transactions','events','tasks','goals','rules','transactionTemplates','chat','accountClosings'];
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
      need(!db.transactions.some(t=>t.accountId===id||t.toAccountId===id)&&!['rules','transactionTemplates','accountClosings'].some(k=>db[k].some(r=>r.accountId===id)),'Conta vinculada a outros registros');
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
    const cmds=[],del=(key,id)=>{if(find(db,key,id))cmds.push(...remove(db,key,id))};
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
