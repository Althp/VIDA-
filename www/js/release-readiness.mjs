// Read-only diagnostics, exclusively used by the homologation Central.
// No input, runtime result or UI action grants release/activation authority.
import {ACTIVE_SCHEMA,V5_ACTIVATION_ENABLED,readSchema,inventory,auditFinancialSnapshot,validatePersistedLegacy,canonical} from './schema-v5.mjs';
import {PRODUCTION_ENABLED,RELEASE_CANDIDATE,rehearseArchiveRecovery} from './vida-v5-runtime.mjs';

export const READINESS_VERSION='1.9.0';
const limit=3*1024*1024; // advisory browser-local measurement; not free-space proof
const pending=Object.freeze([
  ['ci-final','CI do commit 1.9.0 preparado e proteção da main','distribution'],
  ['physical-rc1','Verificações físicas RC1 ainda não confirmadas','distribution'],
  ['physical-rc2','RC2 real na Central: interrupção, reabertura e recuperação','distribution'],
  ['physical-pwa','RC3: iPhone/Safari, PWA, atualização, offline, rascunhos e reconexão','distribution'],
  ['physical-drive','RC3: OAuth, dois aparelhos, conflitos, expiração e falha de rede','distribution'],
  ['physical-parity','RC3: finanças, cartões/faturas, agenda, tarefas, metas, Assessor, busca e preferências','distribution'],
  ['physical-backup','RC3: exportação, restauração isolada e disponibilidade de espaço','distribution'],
  ['physical-native','Notificações e vibração nativas: validar ou decidir escopo explicitamente','distribution'],
  ['distribution-authorization','Autorização separada para distribuição V4, revisão do PR e política de release','distribution'],
  ['device-inventory','Inventário privado de todos os dispositivos e versões atualizadas','activation'],
  ['writer-fence','Congelamento comprovado de todos os escritores V4, inclusive offline','activation'],
  ['reconciliation','Conciliação privada da V4 real, histórico/centavos/tombstones e Drive','activation'],
  ['capacity','Capacidade real de armazenar backups e histórico; alerta 400/limite 500 e 32 MiB','activation'],
  ['private-backup','Cópia V4 independente, SHA-256, readback e restauração verificada','activation'],
  ['pilot','Janela, aparelho piloto, plano de reversão e aprovação para expansão','activation'],
  ['activation-authorization','Autorização específica para ativar V5 em produção','activation']
].map(([id,label,scope])=>Object.freeze({id,label,scope,status:'pending',evidence:'Não comprovado nesta Central'})));
const make=(id,label,status,evidence)=>({id,label,scope:'technical',status,evidence});
const need=(v)=>{if(!v)throw Error('Falha de verificação')};

/** No writes, network or raw-data export. A revision change invalidates the
 * local results. The export contains statuses only (never source rows/tokens).
 * External gates intentionally cannot be supplied by callers. */
export async function inspectReleaseReadiness({runtime,journal,environment={},cryptoProvider=globalThis.crypto,now=()=>new Date().toISOString()}={}){
  const rows=[],push=(...x)=>rows.push(make(...x));
  const guard=ACTIVE_SCHEMA===4&&V5_ACTIVATION_ENABLED===false&&PRODUCTION_ENABLED===false&&RELEASE_CANDIDATE===READINESS_VERSION;
  push('activation-code','Trava de ativação no código',guard?'pass':'fail',guard?'Schema ativo V4; ativação V5 desativada':'Constantes de liberação incompatíveis');
  let before=null,revision=null;
  try{
    before=runtime.get();need(Number.isSafeInteger(before.revision)&&before.revision>=1&&before.db.version===5);
    const db=readSchema(JSON.stringify(before.db));inventory(db);validatePersistedLegacy(db);revision=before.revision;
    push('schema','Schema V5 fictício e invariantes locais','pass','Estrutura, inventário e tombstones válidos');
    const audit=auditFinancialSnapshot(db);push('finance','Conservação financeira e categorias',audit.conserved&&audit.categoryReview===0?'pass':'fail',
      audit.categoryReview===0?'Conservação dos saldos comprovada na revisão local':'Existem categorias para revisar');
    need(Array.isArray(before.quarantine));push('quarantine','Divergências não resolvidas',before.quarantine.length===0?'pass':'fail',before.quarantine.length===0?'Nenhuma quarentena ativa':'Há conflitos que exigem revisão');
  }catch{
    before=null;revision=null;
    for(const [id,label] of [['schema','Schema V5 fictício e invariantes locais'],['finance','Conservação financeira e categorias'],['quarantine','Divergências não resolvidas']])
      if(!rows.some(r=>r.id===id))push(id,label,'fail','Base ausente, inconsistente ou indisponível');
  }
  let archiveGood=false;
  if(before){
    try{
      const report=await runtime.retention();
      need(report.revision===revision&&report.policy==='retain-all'&&Number.isSafeInteger(report.invalid)&&report.invalid===0&&Array.isArray(report.snapshots)&&
        report.snapshots.length>0&&report.snapshots.every(s=>s.valid===true)&&Number.isFinite(report.estimatedBytes)&&report.estimatedBytes>=0);
      archiveGood=true;push('archive','Integridade dos backups referenciados','pass','Referências e SHA-256 verificados, sem poda');
      push('storage','Tamanho local estimado',report.estimatedBytes>=limit||report.warning===true?'pending':'pass',
        report.estimatedBytes>=limit||report.warning===true?'Alerta de volume local; confirme espaço real':'Abaixo do alerta local; espaço livre ainda não comprovado');
    }catch{push('archive','Integridade dos backups referenciados','fail','Referência ausente, corrompida ou revisão alterada');push('storage','Tamanho local estimado','pending','Não aferido');}
    if(archiveGood){
      try{
        const pair=await runtime.rollbackExport(),original=readSchema(pair.v4Backup),current=readSchema(pair.v5Export);
        need(original.version===4&&current.version===5&&pair.requiresManualReview===true&&canonical(current)===canonical(before.db));
        push('rollback','Origem V4 e exportação V5','pass','Par de recuperação confirmado; nenhum downgrade');
      }catch{push('rollback','Origem V4 e exportação V5','fail','Backup de reversão ou revisão inválida');}
      // Export and reconstruct in volatile read-only storage. Protect mobile
      // memory: above the advisory threshold ask for specialized review instead.
      if(rows.find(r=>r.id==='storage').status==='pass'){
        try{
          const raw=await runtime.exportArchive();need(typeof raw==='string'&&new TextEncoder().encode(raw).length<=8*1024*1024);
          const recovery=await rehearseArchiveRecovery(raw,cryptoProvider);
          need(recovery.validated===true&&recovery.revision===revision&&canonical(readSchema(recovery.v5Export))===canonical(before.db));
          push('recovery','Ensaio de restauração isolada','pass','Reprodução em memória da revisão atual');
        }catch{push('recovery','Ensaio de restauração isolada','fail','Reprodução não comprovada; preserve o arquivo');}
      }else push('recovery','Ensaio de restauração isolada','pending','Volume local exige revisão especializada');
    }else{push('rollback','Origem V4 e exportação V5','pending','Verifique os backups antes');push('recovery','Ensaio de restauração isolada','pending','Verifique os backups antes');}
  }else for(const [id,label] of [['archive','Integridade dos backups referenciados'],['storage','Tamanho local estimado'],['rollback','Origem V4 e exportação V5'],['recovery','Ensaio de restauração isolada']])push(id,label,'pending','Base não validada');
  try{const drafts=journal.list();need(Array.isArray(drafts));push('drafts','Leitura dos rascunhos locais','pass','Arquivo legível; nenhum rascunho aplicado ou descartado');}
  catch{push('drafts','Leitura dos rascunhos locais','fail','Não foi possível verificar rascunhos');}
  const support=environment.secure===true&&environment.locks===true&&environment.crypto===true;
  push('browser','Recursos mínimos do navegador',support?'pass':'fail',support?'Contexto seguro, SHA-256 e Web Locks detectados':'Contexto seguro, SHA-256 ou Web Locks indisponível');
  push('pwa','Controle do service worker',environment.workerControlled===true?'pass':'pending',environment.workerControlled===true?'Worker controla a página; não prova atualização física':'Reabra online após implantação; instalação não verificada');
  try{
    const after=runtime.get();need(before&&after.revision===revision&&canonical(after.db)===canonical(before.db)&&canonical(after.quarantine)===canonical(before.quarantine));
    push('revision','Revisão estável durante diagnóstico','pass','Nenhuma alteração observada');
  }catch{
    for(const r of rows)if(['schema','finance','quarantine','archive','storage','rollback','recovery'].includes(r.id)&&r.status==='pass'){r.status='pending';r.evidence='Revisão mudou; execute o diagnóstico novamente';}
    push('revision','Revisão estável durante diagnóstico','fail','A base mudou ou não pôde ser conferida');
  }
  return {format:'vida-rc3-readiness-1',version:READINESS_VERSION,releaseStatus:'prepared',at:now(),revision,fictional:true,activationEnabled:false,decision:'NO-GO',distributionAllowed:false,activationAllowed:false,
    gates:[...rows,...pending.map(r=>({...r}))]};
}
