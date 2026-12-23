import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const today='2026-12-21';
const read=f=>readFileSync(new URL('../www/js/'+f,import.meta.url),'utf8');
function harness() {
  const storage=new Map();
  const ctx=vm.createContext({console,Intl,Date,Math,JSON,Map,Set,Number,String,Array,Object,RegExp,Error,
    setTimeout,clearTimeout,setInterval:()=>0,clearInterval(){},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)}});
  for(const f of ['core.js','operational-form-plan.js','transaction-form-plan.js','finance.js','financial-insights.js','assistant.js','main.js'])vm.runInContext(read(f),ctx,{filename:f});
  const run=source=>vm.runInContext(source,ctx);
  const json=source=>JSON.parse(run('JSON.stringify('+source+')'));
  function setup(transactions=[],rules=[],accounts) {
    ctx.fixture={transactions,rules,accounts};
    run(`db=defaultDB('QA fictícia');db.accounts=fixture.accounts||db.accounts;
      db.transactions=fixture.transactions;db.rules=fixture.rules;
      getCategory('cat-food').budget=35000;saveDB();`);
  }
  function report(filter={},date=today){ctx.filter=filter;ctx.date=date;return json('financialInsightReport(filter,date)');}
  return {run,json,setup,report,storage};
}
const tx=(id,date,type,amount,accountId='bank',categoryId='cat-food',extra={})=>({id,date,type,amount,accountId,categoryId,note:id,...extra});
const accounts=[{id:'bank',name:'Banco QA',type:'checking',initial:100000},{id:'card',name:'Cartão QA',type:'credit',initial:0},{id:'invest',name:'Invest QA',type:'invest',initial:20000}];
const base=[
  tx('nov-food-a','2026-11-02','expense',10000),tx('nov-food-b','2026-11-14','expense',10000),
  tx('nov-card','2026-11-09','expense',30000,'card','cat-shop'),
  tx('nov-pay','2026-11-20','transfer',10000,'bank','',{toAccountId:'card'}),
  tx('dec-payroll','2026-12-01','income',50000,'bank','cat-salary'),
  tx('dec-food-a','2026-12-02','expense',20000),tx('dec-food-b','2026-12-14','expense',10000),
  tx('dec-card','2026-12-09','expense',12000,'card','cat-shop',{installment:{index:1,total:3,groupId:'g'}}),
  tx('dec-pay','2026-12-20','transfer',10000,'bank','',{toAccountId:'card'}),
  tx('dec-refund','2026-12-21','income',2000,'card','cat-other-in',{note:'Estorno registrado'}),
  tx('future-pay','2026-12-28','transfer',7000,'bank','',{toAccountId:'card'}),
  tx('late-nov','2026-11-29','income',100,'bank','cat-salary')
];
test('P13.1: saldo V4, caixa, investimento, dívida e crédito de cartões; transferência não duplica despesa',()=>{
  const h=harness();h.setup(base,[],accounts);const r=h.report();
  assert.deepEqual([r.current.income,r.current.expense,r.current.net,r.current.transfers],[52000,42000,10000,1]);
  assert.deepEqual([r.balances.cash,r.balances.investments,r.balances.debt,r.balances.cardCredit,r.balances.net],[80100,20000,20000,0,80100]);
  assert.equal(r.balances.net,h.run("Array.from(accountBalancesAt('2026-12-21').values()).reduce((a,b)=>a+b,0)"));
  assert.equal(r.balances.net-r.before.net,r.current.net);
  assert.equal(r.history.length,6);assert.equal(r.history.at(-1).date,today);
  assert(!r.rows.some(t=>t.id==='future-pay'));assert.equal(r.filter.prevTo,'2026-11-21');assert(!r.priorRows.some(t=>t.id==='late-nov'));
});
test('P13.1: crédito excedente não é dinheiro em banco e limite não integra patrimônio',()=>{
  const h=harness();h.setup([tx('transfer','2026-12-03','transfer',25000,'bank','',{toAccountId:'card'})],[],accounts.map(a=>({...a,limit:900000})));
  const r=h.report();assert.equal(r.balances.cash,75000);assert.equal(r.balances.cardCredit,25000);assert.equal(r.balances.debt,0);assert.equal(r.balances.net,120000);
  assert.equal(r.current.net,0);
});
test('P13.4: mês parcial compara dias equivalentes, mês completo e fevereiro bissexto',()=>{
  const h=harness();h.setup([],[],accounts);
  const a=h.report({month:'2024-03'},'2024-03-31');assert.equal(a.filter.prevTo,'2024-02-29');
  const b=h.report({month:'2024-02'},'2024-03-31');assert.equal(b.filter.to,'2024-02-29');assert.equal(b.filter.prevTo,'2024-01-31');
  const c=h.report({month:'2026-12'},'2026-12-21');assert.equal(c.filter.to,'2026-12-21');
  assert.equal(h.report({month:'2099-01'}).filter.month,'2026-12');
  assert.equal(h.report({month:'2026-00'}).filter.month,'2026-12');
});
test('P13.4/P13.5: conta e categoria consistentes; transferência aparece nas duas contas e fica neutra',()=>{
  const h=harness();h.setup(base,[],accounts);
  const r=h.report({account:'card'});assert.deepEqual([r.current.expense,r.current.income,r.current.transfers],[12000,2000,1]);assert.equal(r.balances.net,-20000);
  const bank=h.report({account:'bank'});assert(bank.rows.some(t=>t.id==='dec-pay'));
  const cat=h.report({account:'bank',category:'cat-food'});assert.deepEqual(cat.rows.map(t=>t.id),['dec-food-b','dec-food-a']);
  assert.equal(cat.current.expense,30000);assert.equal(cat.categories[0].previous,20000);assert.equal(cat.categories[0].percent,50);
  assert.equal(cat.balances.net,bank.balances.net,'categoria não redefine patrimônio');
  assert.equal(cat.current.expense,cat.categories.reduce((s,c)=>s+c.current,0));
});
test('P13.4: anterior zero sem percentual fabricado; categoria antiga sem gasto ainda comparável',()=>{
  const h=harness();h.setup([tx('new','2026-12-03','expense',1234),tx('old','2026-11-03','expense',1000,'bank','cat-shop')],[],accounts);
  const r=h.report();const food=r.categories.find(c=>c.id==='cat-food'),shop=r.categories.find(c=>c.id==='cat-shop');
  assert.equal(food.percent,null);assert.equal(food.delta,1234);assert.equal(shop.percent,-100);assert.equal(shop.delta,-1000);
});
test('P13.2: padrões mensais e semanais conservadores; regras e parcelas não viram sugestões',()=>{
  const h=harness();const rows=[];
  ['2026-09-10','2026-10-10','2026-11-10','2026-12-10'].forEach((d,i)=>rows.push(tx('stream'+i,d,'expense',2000+i*10,'bank','cat-bills',{note:'Streaming QA'})));
  ['2026-12-02','2026-12-09','2026-12-16'].forEach((d,i)=>{
    rows.push(tx('week'+i,d,'expense',5000,'bank','cat-food',{note:'Feira QA'}));
    rows.push(tx('rule'+i,d,'expense',5000,'bank','cat-food',{note:'Regra QA',ruleId:'r'}));
    rows.push(tx('install'+i,d,'expense',5000,'bank','cat-food',{note:'Parcela QA',installment:{index:i+1,total:3}}));
    rows.push(tx('variable'+i,d,'expense',2000*(i+1),'bank','cat-food',{note:'Variável QA'}));
    rows.push(tx('duplicate'+i,d,'expense',2000,'bank','cat-food',{note:'Duplicado QA'}));
  });
  rows.push(tx('same-day','2026-12-16','expense',2000,'bank','cat-food',{note:'Duplicado QA'}));
  h.setup(rows,[{id:'r',active:true,type:'expense',amount:5000,accountId:'bank',categoryId:'cat-food',day:7,description:'Regra QA'}],accounts);
  const r=h.report();assert.deepEqual(r.recurring.candidates.map(c=>[c.description,c.cadence]),[['Feira QA','Semanal'],['Streaming QA','Mensal']]);
  assert.equal(r.recurring.configured.length,1);assert.equal(r.recurring.candidates[0].ids.length,3);
  assert.equal(h.report({category:'cat-food'}).recurring.candidates.length,1);
});
test('P13.3: orçamento e diferença com base mínima; não confunde cartão com caixa',()=>{
  const h=harness();h.setup(base,[],accounts);
  const r=h.report();assert(r.alerts.some(a=>a.kind==='budget'&&a.category==='cat-food'));
  assert(r.alerts.some(a=>a.kind==='variation'&&a.category==='cat-food'));
  assert.equal(r.pressure.start,80100);assert.equal(r.pressure.end,73100);
  assert(!h.report({account:'bank'}).alerts.some(a=>a.kind==='budget'));
  assert.equal(h.report({account:'card'}).pressure,null);assert.equal(h.report({category:'cat-food'}).pressure,null);
  assert.equal(h.report({month:'2026-11'}).pressure,null);
});
test('P13.3: usando projeção V4, fechamento e mudança líquida do dia, futuras regras não duplicadas',()=>{
  const h=harness();
  const future=[tx('payment','2026-12-24','transfer',15000,'bank','',{toAccountId:'card'}),
    tx('deposit','2026-12-24','income',15000,'bank','cat-salary'),
    tx('card-purchase','2026-12-25','expense',40000,'card','cat-shop'),
    tx('materialized','2026-12-28','expense',6000,'bank','cat-bills',{ruleId:'bill'})];
  h.setup(future,[{id:'bill',active:true,type:'expense',amount:6000,accountId:'bank',categoryId:'cat-bills',day:28,description:'Conta QA'}],accounts);
  h.run("db.accountClosings=[{id:'close',accountId:'bank',date:'2026-12-21',balance:5000}];saveDB()");
  const r=h.report();assert.equal(r.pressure.start,5000);assert.equal(r.pressure.end,-1000);assert.equal(r.pressure.lowest.date,'2026-12-28');
  assert.equal(r.pressure.upcoming.length,2);assert(r.alerts.some(a=>a.kind==='cash'));assert(r.alerts.some(a=>a.kind==='upcoming'));
});
test('P13.3: histórico inválido ou possível pagamento legado impede recomendações',()=>{
  const h=harness();h.setup([...base,tx('bad','2026-12-21','expense',-123)],[],accounts);
  let r=h.report();assert.equal(r.quality,true);assert.equal(r.suppressed,true);assert.deepEqual(r.alerts,[]);
  h.setup([...base,tx('legacy','2026-12-21','expense',1000,'bank','cat-bills',{note:'paguei fatura do cartão QA'})],[],accounts);
  r=h.report();assert.equal(r.quality,true);assert.equal(r.alerts.length,0);
});
test('P13.5: relatório CSV contém todo o filtro, valores em centavos corretos e protege fórmulas',()=>{
  const h=harness();h.setup([...base,tx('formula','2026-12-03','expense',100,'bank','cat-food',{note:'=1+1'})],[],accounts);
  const r=h.report({account:'bank',category:'cat-food'});
  h.run("financialInsightView.month='2026-12';financialInsightView.account='bank';financialInsightView.category='cat-food'");
  const csv=h.run("insightCSV(financialInsightReport(financialInsightView,'2026-12-21'))");
  assert.equal(csv.split('\r\n').length,r.rows.length+1);assert(csv.includes('"\'=1+1"'));assert(!csv.includes('dec-card'));assert(csv.includes('"1,00"'));
});
test('P13.5: detalhe progressivo não limita dados, exportação ou totais; reconciliação com extrato V4',()=>{
  const h=harness();h.setup(Array.from({length:125},(_,i)=>tx('t'+i,'2026-12-01','expense',101,'bank','cat-food')),[],accounts);
  const r=h.report();assert.equal(r.rows.length,125);assert.equal(r.current.expense,12625);
  assert.equal(r.current.expense,h.run("monthlyPeriodTotals('2026-12',21).expense"));
  const html=h.run("insightDetailHTML(financialInsightReport({},'2026-12-21'))");
  assert.equal((html.match(/class="intel-detail-row"/g)||[]).length,50);assert.match(html,/50 de 125/);
  const csv=h.run("insightCSV(financialInsightReport({},'2026-12-21'))");assert.equal(csv.split('\r\n').length,126);
});
test('P13.6: consultas do Assessor usam a mesma base sem editar nem gravar histórico financeiro',()=>{
  const h=harness();const date=h.run('todayISO()');const month=date.slice(0,7);
  h.setup([tx('food',month+'-01','expense',12345,'bank','cat-food'),tx('salary',month+'-01','income',50000,'bank','cat-salary')],[],accounts);
  const before=h.run('JSON.stringify(db)'),stored=h.storage.get('vidaplus.v2');
  const answer=h.run("assistantReply('qual meu patrimônio?').text");assert.match(answer,/Saldo líquido registrado/);
  assert.match(h.run("assistantReply('comparar despesas').text"),/Despesas/);
  assert.match(h.run("assistantReply('alertas financeiros').text"),/registros disponíveis|alerta/);
  assert.match(h.run("assistantReply('gastos recorrentes').text"),/180 dias/);
  assert.match(h.run("assistantReply('comparar despesas semana passada?').text"),/compara meses/);
  assert.equal(h.run('JSON.stringify(db)'),before);assert.equal(h.storage.get('vidaplus.v2'),stored);
});
test('consulta de relatório nunca intercepta uma operação explícita e não ativa V5',()=>{
  const h=harness();h.setup([],[],accounts);
  assert.equal(h.run("insightAssistantAnswer('registre gasto recorrente','registre gasto recorrente')"),null);
  const rejected=h.run("db.version=5;try{financialInsightReport();false}catch(e){true}");
  assert(rejected);assert.equal(h.run('DB_VERSION'),4);
});
test('leitura repetida, filtros e exportação preservam todos os bytes locais e o backup',()=>{
  const h=harness();h.setup(base,[],accounts);h.storage.set('vidaplus.autobackup','backup fictício');
  const before=h.run('JSON.stringify(db)'),stored=[...h.storage];
  for(const filter of [{},{account:'card'},{category:'cat-food'},{month:'2026-11'}])h.report(filter);
  h.run("insightCSV(financialInsightReport({},'2026-12-21'))");
  assert.equal(h.run('JSON.stringify(db)'),before);assert.deepEqual([...h.storage],stored);
});
test('sem dados suficientes: sem percentuais fictícios nem alertas de aumento',()=>{
  const h=harness();h.setup([],[],[]);const r=h.report();
  assert.equal(r.balances,null);assert.equal(r.change.percent,null);assert.equal(r.alerts.length,0);assert.deepEqual(r.categories,[]);
});
test('limites de centavos são rejeitados, sem aprovar resultado com estouro',()=>{
  const h=harness();h.setup([tx('huge','2026-12-01','income',Number.MAX_SAFE_INTEGER,'bank','cat-salary'),tx('extra','2026-12-02','income',1,'bank','cat-salary')],[],accounts);
  assert.throws(()=>h.report(),/limite seguro/);
});

test('P24.6: suggestions require past unanimous evidence at distinct dates, protect links and never mutate',()=>{
 const h=harness(),evidence=['2026-10-01','2026-11-01','2026-12-01'].map((d,i)=>tx('h'+i,d,'expense',100,'bank','cat-food',{note:'Mercado São José'}));
 const target=tx('target','2026-12-05','expense',999,'bank','cat-shop',{note:'MERCADO SAO JOSE'});
 const linked=tx('linked','2026-12-06','expense',999,'bank','cat-shop',{note:target.note,ruleId:'r'});
 const future=tx('future','2026-12-28','expense',100,'bank','cat-shop',{note:target.note});
 h.setup([...evidence,target,linked,future],[],accounts);
 let before=h.run('JSON.stringify(db)'),r=h.json("reclassificationCandidates(financialInsightReport({},'2026-12-21').rows)");
 assert.equal(r.length,1);assert.equal(r[0].snapshot.id,'target');assert.equal(r[0].categoryId,'cat-food');assert.equal(r[0].count,3);
 assert.equal(h.run('JSON.stringify(db)'),before);
 h.setup([...evidence,target,tx('conflict','2026-12-02','expense',100,'bank','cat-shop',{note:target.note})],[],accounts);
 assert(!h.json("reclassificationCandidates([db.transactions.find(t=>t.id==='target')])").length);
 h.setup([evidence[0],{...evidence[0],id:'other'},evidence[1],target],[],accounts);
 assert.equal(h.json("reclassificationCandidates([db.transactions.at(-1)])").length,0);
});
test('P25.5: first critical date differs from minimum, same-day netting and current negative case',()=>{
 const h=harness(),a=[{id:'bank',type:'checking',name:'Banco',initial:10000}];
 h.setup([tx('out1','2026-12-23','expense',12000),tx('out2','2026-12-25','expense',3000),tx('income','2026-12-23','income',1000,'bank','cat-salary')],[],a);
 const r=h.report();assert.deepEqual(r.pressure.firstCritical,{date:'2026-12-23',total:-1000});assert.deepEqual(r.pressure.lowest,{date:'2026-12-25',total:-4000});
 h.setup([],[],[{...a[0],initial:-100}]);assert.deepEqual(h.report().pressure.firstCritical,{date:today,total:-100});
 h.setup([],[],a);assert.equal(h.report().pressure.firstCritical,null);
});
test('P26.3/P26.4: weekday totals and normalized descriptions reconcile filtered expense totals',()=>{
 const h=harness();
 h.setup([tx('a','2026-12-01','expense',100,'bank','cat-food',{note:'Mercado São José'}),tx('b','2026-12-02','expense',200,'bank','cat-food',{note:'MERCADO SAO JOSE'}),tx('c','2026-12-02','expense',300,'bank','cat-food',{note:'Compra'}),tx('d','2026-12-02','income',400,'bank','cat-salary')],[],accounts);
 const before=h.run('JSON.stringify(db)'),p=h.json("insightSpendingPatterns(financialInsightReport({},'2026-12-21').rows)");
 assert.equal(p.days[2].total,100);assert.equal(p.days[3].total,500);assert.equal(p.ranked[0].total,300);assert.equal(p.unnamed,300);
 assert.equal(p.days.reduce((sum,d)=>sum+d.total,0),600);assert.equal(p.ranked.reduce((sum,g)=>sum+g.total,0)+p.unnamed,600);assert.equal(h.run('JSON.stringify(db)'),before);
});

test('P26.2 custom equal inclusive periods compare filtered flows including leap day and reject overlap',()=>{
 const h=harness();
 h.setup([tx('prior','2024-02-29','expense',100),tx('current','2024-03-02','expense',150),tx('out','2024-03-03','expense',999),tx('transfer','2024-03-01','transfer',500,'bank','',{toAccountId:'card'})],[],accounts);
 const before=h.run('JSON.stringify(db)');
 const r=h.json("insightComparePeriods({from:'2024-03-01',to:'2024-03-02',previousFrom:'2024-02-28'},'2024-03-02')");
 assert.equal(r.duration,2);assert.equal(r.previousTo,'2024-02-29');assert.equal(r.current.expense,150);assert.equal(r.previous.expense,100);assert.equal(r.current.transfers,1);
 assert.equal(r.metrics.find(m=>m.key==='expense').percent,50);assert.equal(r.current.net,-150);
 assert(h.run("(()=>{try{insightComparePeriods({from:'2024-03-01',to:'2024-03-02',previousFrom:'2024-02-29'},'2024-03-02');return false}catch(e){return true}})()"));
 assert.equal(h.run('JSON.stringify(db)'),before);
});

test('P25.1 refund is a separate credit, V4 sync deduplicates the deterministic ID and keeps link',()=>{
 const h=harness();h.setup([tx('original','2026-12-01','expense',1000)],[],accounts);
 h.run("const refundFixture=VidaRefundV4.plan(db,db.transactions[0],{amount:400,date:'2026-12-05',categoryId:'cat-other-in',note:'Reembolso QA'},{today:'2026-12-21',now:1});db=VidaOperationalPlan.apply(db,refundFixture);saveDB()");
 const r=h.report();assert.equal(r.current.expense,1000);assert.equal(r.current.income,400);assert.equal(r.current.refundIncome,400);assert.equal(r.current.net,-600);
 const merged=h.json('syncMergeDatabases(JSON.parse(JSON.stringify(db)),JSON.parse(JSON.stringify(db)))');
 assert.equal(merged.transactions.length,2);assert.equal(merged.transactions.find(t=>t.refundOf)?.refundOf,'original');
 assert(h.run("(()=>{try{VidaTransactionPlan.plan(db.transactions,{action:'delete',id:'original'});return false}catch(e){return true}})()"));
});
