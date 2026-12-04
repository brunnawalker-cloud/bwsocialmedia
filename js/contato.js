// Site público: formulário de contato (vira cartão em "A abordar" no painel) e o aviso de cookies (LGPD).
(() => {
  /* ---------- formulário ---------- */
  const form = document.getElementById('form-contato');
  if (form) {
    const abriu = Date.now(), msg = document.getElementById('ct-msg');
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      msg.className = 'ct-msg full';
      if ((d.nome || '').trim().length < 2) { msg.textContent = 'Escreva seu nome.'; msg.classList.add('erro'); return form.nome.focus(); }
      if (!d.whatsapp.trim() && !d.instagram.trim()) { msg.textContent = 'Deixe seu WhatsApp ou seu Instagram para eu te responder.'; msg.classList.add('erro'); return form.whatsapp.focus(); }
      const bt = form.querySelector('button'); bt.disabled = true; msg.textContent = 'Enviando…';
      try {
        const r = await fetch('/api/contato', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, t: Date.now() - abriu }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.erro || 'Não deu pra enviar agora. Me chama no WhatsApp!');
        window.bwMarco?.('enviou-formulario');
        const primeiro = d.nome.trim().split(/\s+/)[0];
        const ok = document.createElement('div'); ok.className = 'ct-ok';
        const b = document.createElement('b'); b.textContent = `Recebi, ${primeiro}!`;
        const p = document.createElement('p'); p.textContent = 'Vou olhar sua marca com calma e te respondo em breve.';
        ok.append(b, p); form.replaceWith(ok);
      } catch (err) { msg.textContent = err.message; msg.classList.add('erro'); bt.disabled = false; }
    });
  }

  /* ---------- aviso de cookies ---------- */
  // "Aceitar": libera métricas e, no futuro, ferramentas de terceiros (Clarity, Google Analytics).
  // "Recusar": o site para de medir esta pessoa (js/rastreio.js confere a escolha antes de enviar).
  let escolha = null;
  try { escolha = localStorage.getItem('bw-cookies'); } catch {}
  if (escolha || /^\/(admin|painel|contrato)/.test(location.pathname)) return;
  const caixa = document.createElement('div');
  caixa.className = 'cookies'; caixa.setAttribute('role', 'dialog'); caixa.setAttribute('aria-label', 'Aviso de cookies');
  caixa.innerHTML = '<p>Este site guarda alguns dados no seu navegador para medir as visitas de forma anônima (sem nome, e-mail ou IP). Veja a <a href="/privacidade">política de privacidade</a>.</p><div><button type="button" class="sim">Aceitar</button><button type="button" class="nao">Recusar</button></div>';
  const fecha = v => {
    try { localStorage.setItem('bw-cookies', v); if (v === 'nao') ['bw-v', 'bw-s'].forEach(k => { localStorage.removeItem(k); sessionStorage.removeItem(k); }); } catch {}
    caixa.remove();
    document.dispatchEvent(new CustomEvent('bw-cookies', { detail: v }));
  };
  caixa.querySelector('.sim').addEventListener('click', () => fecha('sim'));
  caixa.querySelector('.nao').addEventListener('click', () => fecha('nao'));
  const mostra = () => document.body.append(caixa);
  // espera a abertura animada do site terminar
  if (document.readyState === 'complete') setTimeout(mostra, 2800); else addEventListener('load', () => setTimeout(mostra, 2800));
})();
