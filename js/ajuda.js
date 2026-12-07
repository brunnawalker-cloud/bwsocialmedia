// Botão "Preciso de ajuda" de todas as telas do sistema (/admin, /equipe, /aprovar).
// A pessoa escreve o problema; o chamado vai com a tela e o usuário para /api/chamados e a Brunna é avisada.
// Cada página pode dizer quem é e onde está com window.bwAjuda = { senha(), quem(), tela() }.
// <script src="/js/ajuda.js" data-lugar="topo"> põe o botão no alto (para telas com barra fixa embaixo).
(() => {
  const lugar = (document.currentScript && document.currentScript.dataset.lugar) || 'baixo';
  const ler = k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
  const cfg = () => window.bwAjuda || {};
  const senha = () => (cfg().senha && cfg().senha()) || ler('bw-equipe') || ler('bw-painel');
  const codigo = () => (location.pathname.startsWith('/aprovar') ? new URLSearchParams(location.search).get('c') || '' : '');
  const quem = () => (cfg().quem && cfg().quem()) || (location.pathname.startsWith('/admin') && senha() ? 'Brunna' : '');
  const tela = () => (cfg().tela && cfg().tela()) || `${document.title.replace(/ · Brunna Walker$/, '')} (${location.pathname}${location.hash})`;
  const previa = new URLSearchParams(location.search).get('previa') === '1';

  const css = `
  .aj-botao{position:fixed;z-index:60;right:14px;${lugar === 'topo' ? 'top:calc(10px + env(safe-area-inset-top))' : 'bottom:calc(92px + env(safe-area-inset-bottom))'};display:inline-flex;align-items:center;gap:.4rem;padding:.55rem .9rem;border-radius:99px;border:1px solid rgba(61,14,24,.18);background:#fff;color:#3D0E18;font:600 .8rem/1 "Josefin Sans",system-ui,sans-serif;letter-spacing:.04em;box-shadow:0 8px 22px -12px rgba(61,14,24,.5);cursor:pointer}
  .aj-botao svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}
  .aj-botao:hover{background:#3D0E18;color:#FBF7EE}
  .aj-dlg{width:min(460px,calc(100% - 24px));margin:auto;padding:0;border:1px solid #EADFCF;border-radius:22px;background:#FBF7EE;color:#3D0E18}
  .aj-dlg::backdrop{background:rgba(61,14,24,.35)}
  .aj-dlg form{display:grid;gap:.8rem;padding:1.2rem 1.2rem 1.1rem}
  .aj-dlg h2{font-family:"Bodoni Moda",Georgia,serif;font-weight:400;font-size:1.7rem;line-height:1.1;margin:0}
  .aj-dlg p{margin:0;color:#7D6266;font-size:.92rem;line-height:1.45}
  .aj-dlg label{display:grid;gap:.3rem;font-size:.8rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#7D6266}
  .aj-dlg textarea,.aj-dlg input{font:inherit;font-size:1rem;letter-spacing:0;text-transform:none;color:#3D0E18;padding:.7rem .8rem;border-radius:12px;border:1px solid #DCCCB8;background:#fff;width:100%;box-sizing:border-box}
  .aj-dlg textarea{min-height:120px;resize:vertical}
  .aj-linha{display:flex;gap:.6rem;justify-content:flex-end;align-items:center;flex-wrap:wrap}
  .aj-linha button{min-height:46px;padding:.6rem 1.2rem;border-radius:99px;font:600 .82rem "Josefin Sans",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;cursor:pointer}
  .aj-volta{border:1px solid #DCCCB8;background:#fff;color:#3D0E18}
  .aj-manda{border:0;background:#3D0E18;color:#FBF7EE}
  .aj-erro{color:#9B1C2A!important;font-weight:600;min-height:1em}
  .aj-ok{padding:.9rem 1rem;border-radius:14px;background:#E6F1EA;color:#1F5F3A!important;font-weight:600}
  .aj-tela{font-size:.8rem!important}
  @media print{.aj-botao{display:none}}`;
  document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
  document.body.insertAdjacentHTML('beforeend', `
    <button type="button" class="aj-botao" id="aj-botao" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17.2v.1"/></svg>Preciso de ajuda</button>
    <dialog class="aj-dlg" id="aj-dlg" aria-labelledby="aj-tit">
      <form id="aj-form" novalidate>
        <h2 id="aj-tit">Precisa de ajuda?</h2>
        <p>Conte o que aconteceu ou o que você não conseguiu fazer. A Brunna recebe junto com a tela em que você está.</p>
        <label id="aj-nome-campo" hidden>Seu nome<input id="aj-nome" maxlength="80" autocomplete="name"></label>
        <label>O que aconteceu?<textarea id="aj-texto" maxlength="3000" required placeholder="Ex.: cliquei em salvar e apareceu um erro"></textarea></label>
        <p class="aj-tela" id="aj-tela"></p>
        <p class="aj-erro" id="aj-erro" role="alert"></p>
        <div class="aj-linha"><button type="button" class="aj-volta" id="aj-volta">Voltar</button><button type="submit" class="aj-manda" id="aj-manda">Mandar</button></div>
      </form>
    </dialog>`);

  const dlg = document.getElementById('aj-dlg'), form = document.getElementById('aj-form');
  const el = id => document.getElementById(id);
  el('aj-botao').addEventListener('click', () => {
    form.reset(); el('aj-erro').textContent = ''; el('aj-manda').disabled = false; el('aj-manda').hidden = false;
    el('aj-texto').hidden = false; el('aj-texto').parentElement.hidden = false;
    el('aj-nome-campo').hidden = !!(senha() || codigo() || quem());
    el('aj-tela').textContent = `Tela: ${tela()}`;
    el('aj-volta').textContent = 'Voltar';
    form.querySelector('.aj-ok')?.remove();
    dlg.showModal(); el('aj-texto').focus();
  });
  el('aj-volta').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', ev => { if (ev.target === dlg) dlg.close(); });
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const texto = el('aj-texto').value.trim();
    if (texto.length < 5) { el('aj-erro').textContent = 'Conte um pouco mais sobre o problema.'; return; }
    if (previa) { mostraOk('Prévia: no link de verdade isto vai para a Brunna.'); return; }
    el('aj-manda').disabled = true; el('aj-erro').textContent = '';
    try {
      const c = codigo(), s = c ? '' : senha(); // no link do cliente vale o código, nunca a senha salva neste aparelho
      const r = await fetch('/api/chamados' + (c ? '?c=' + encodeURIComponent(c) : ''), {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', ...(s ? { Authorization: 'Bearer ' + encodeURIComponent(s) } : {}) },
        body: JSON.stringify({ texto, tela: tela(), usuario: quem() || el('aj-nome').value.trim() || null }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || `Não deu para mandar agora (erro ${r.status}).`);
      mostraOk('Recebido! A Brunna já foi avisada e vai olhar.');
    } catch (e) { el('aj-erro').textContent = e.message + ' Se continuar, chame a Brunna no WhatsApp.'; el('aj-manda').disabled = false; }
  });
  function mostraOk(msg) {
    el('aj-texto').parentElement.hidden = true; el('aj-nome-campo').hidden = true; el('aj-manda').hidden = true;
    el('aj-volta').textContent = 'Fechar';
    el('aj-erro').insertAdjacentHTML('beforebegin', `<p class="aj-ok">${msg}</p>`);
  }

  // no painel da Brunna (/admin): mostra quantos chamados estão abertos no atalho da Equipe
  if (location.pathname.startsWith('/admin')) {
    const conta = async () => {
      const s = senha(); if (!s) return;
      try {
        const r = await fetch('/api/chamados', { cache: 'no-store', headers: { Authorization: 'Bearer ' + encodeURIComponent(s) } });
        if (!r.ok) return;
        const n = (await r.json()).chamados.filter(c => !c.resolvido).length;
        const a = document.querySelector('.ad-ilha a[href^="/equipe"]'); if (!a) return;
        let b = a.querySelector('.aj-num');
        if (!b) { a.insertAdjacentHTML('beforeend', '<b class="ad-ilha-num aj-num" title="Pedidos de ajuda abertos"></b>'); b = a.querySelector('.aj-num'); }
        b.hidden = !n; b.textContent = n; a.href = n ? '/equipe#chamados' : '/equipe';
      } catch {}
    };
    setTimeout(conta, 1500); setInterval(conta, 180000);
  }
})();
