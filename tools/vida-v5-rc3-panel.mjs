import {inspectReleaseReadiness,READINESS_VERSION} from '../www/js/release-readiness.mjs';
export function mountRC3Panel(root,{runtime,journal,environment,download,cryptoProvider=globalThis.crypto}){
  const doc=root.ownerDocument;
  root.innerHTML='<h3>Prontidão operacional 1.9.0</h3><p><strong>NO-GO — versão preparada, distribuição bloqueada.</strong> Diagnóstico local, sem gravações ou acesso ao Drive. A aprovação técnica não substitui os testes físicos nem autoriza liberação.</p><div class="form-actions"><button type="button" class="btn primary" data-ready="check">Executar diagnóstico</button><button type="button" class="btn ghost" data-ready="export" disabled>Exportar checklist</button></div><p data-ready="status" role="status" aria-live="polite">Aguardando verificação.</p><div data-ready="rows"></div>';
  const el=k=>root.querySelector('[data-ready="'+k+'"]');let report=null,busy=false;
  const labels={pass:'Verificado',fail:'Bloqueado',pending:'Pendente'};
  const scopes={technical:'Verificações locais',distribution:'Distribuição — pendências externas',activation:'Migração — pendências privadas'};
  function render(){
    const target=el('rows');target.replaceChildren();
    for(const [scope,label] of Object.entries(scopes)){
      const section=doc.createElement('section'),h=doc.createElement('h4');h.textContent=label;section.append(h);
      const list=doc.createElement('ul');list.style.cssText='padding-inline-start:20px;line-height:1.5';
      for(const r of report.gates.filter(r=>r.scope===scope)){
        const li=doc.createElement('li'),b=doc.createElement('strong'),small=doc.createElement('div');b.textContent=labels[r.status]+' — '+r.label;small.textContent=r.evidence;small.className='hint';li.append(b,small);list.append(li);
      }
      section.append(list);target.append(section);
    }
    const count=r=>report.gates.filter(g=>g.status===r).length;
    el('status').textContent='NO-GO · '+count('pass')+' verificado(s) · '+count('fail')+' bloqueado(s) · '+count('pending')+' pendente(s). Revisão '+(report.revision??'indisponível')+'.';
  }
  el('check').onclick=async()=>{
    if(busy)return;busy=true;report=null;el('check').disabled=true;el('export').disabled=true;el('rows').replaceChildren();el('status').textContent='Verificando sem alterar dados…';
    try{report=await inspectReleaseReadiness({runtime,journal,environment:environment(),cryptoProvider});if(!root.isConnected)return;render();el('export').disabled=false;}
    catch(_){el('status').textContent='Diagnóstico indisponível; produção permanece bloqueada.';}
    finally{busy=false;el('check').disabled=false;}
  };
  el('export').onclick=async()=>{
    if(!report||busy)return;
    try{if(runtime.get().revision!==report.revision){el('status').textContent='Revisão alterada. Execute novo diagnóstico antes de exportar.';el('export').disabled=true;return;}}
    catch(_){el('status').textContent='Base indisponível; execute novo diagnóstico.';el('export').disabled=true;return;}
    download('vida-'+READINESS_VERSION+'-checklist.json',JSON.stringify(report,null,2));
  };
}
