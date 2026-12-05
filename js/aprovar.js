// Página do cliente (/aprovar?c=código): vê os conteúdos prontos, aprova ou pede ajuste. Sem senha.
(() => {
  const codigo = new URLSearchParams(location.search).get('c') || '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const quando = (d, h) => {
    if (!d) return '';
    const x = new Date(d + 'T12:00:00');
    return x.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) + (h ? ` · ${h}` : '');
  };
  let itens = [];

  function cartao(i) {
    const pend = i.etapa === 'cliente';
    return `<article class="ap-item" data-id="${i.id}">
      <div class="ap-topo">${i.formato ? `<span class="ap-selo">${esc(i.formato)}</span>` : ''}<span>${esc(quando(i.data, i.hora))}</span></div>
      <h2>${esc(i.titulo)}</h2>
      ${i.video_url ? `<a class="ap-video" href="${esc(i.video_url)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Assistir</a>` : ''}
      ${i.legenda ? `<details class="ap-texto"${pend ? ' open' : ''}><summary>Legenda</summary><div>${esc(i.legenda)}</div></details>` : ''}
      ${i.roteiro && !i.video_url ? `<details class="ap-texto"><summary>Roteiro</summary><div>${esc(i.roteiro)}</div></details>` : ''}
      ${pend ? `<div class="ap-botoes"><button type="button" class="ap-sim" data-acao="aprovar">Aprovar</button><button type="button" class="ap-nao" data-acao="ajuste">Pedir ajuste</button></div>
        <form class="ap-nota" hidden><label for="n${i.id}">O que você quer mudar?</label><textarea id="n${i.id}" maxlength="1500" required></textarea>
        <p class="ad-erro" role="alert"></p><button class="btn btn-laranja btn-sem-seta" type="submit">Mandar o ajuste</button></form>`
        : `<p class="ap-feito ok">Aprovado ✓${i.etapa === 'postado' ? ' · já postado' : ''}</p>`}
    </article>`;
  }

  function contador() {
    const n = itens.filter(i => i.etapa === 'cliente').length;
    document.getElementById('ap-sub').textContent = n
      ? `${n} conteúdo${n === 1 ? '' : 's'} esperando você`
      : 'Tudo em dia por aqui. Quando tiver conteúdo novo, ele aparece neste link.';
  }
  function desenha() {
    const pend = itens.filter(i => i.etapa === 'cliente'), ok = itens.filter(i => i.etapa !== 'cliente');
    contador();
    document.getElementById('ap-lista').innerHTML =
      (pend.length ? pend.map(cartao).join('') : '<p class="ap-vazio">Nada para aprovar agora 🤍</p>') +
      (ok.length ? `<p class="ap-sec">Aprovados recentemente</p>${ok.map(cartao).join('')}` : '');
  }

  async function responde(id, acao, nota, art) {
    const r = await fetch('/api/aprovar?c=' + encodeURIComponent(codigo), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, acao, nota }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok && r.status !== 409) throw new Error(j.erro || 'Não deu agora. Tenta de novo.');
    const i = itens.find(x => x.id === id);
    if (acao === 'aprovar') { i.etapa = 'aprovado'; desenha(); }
    else { itens = itens.filter(x => x.id !== id); art.outerHTML = `<p class="ap-feito aj">Ajuste enviado para a equipe: “${esc(nota)}”</p>`; contador(); }
  }

  document.getElementById('ap-lista').addEventListener('click', async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const art = b.closest('.ap-item'), id = +art.dataset.id;
    if (b.dataset.acao === 'ajuste') { const f = art.querySelector('.ap-nota'); f.hidden = false; f.querySelector('textarea').focus(); return; }
    b.disabled = true;
    try { await responde(id, 'aprovar', '', art); } catch (e) { b.disabled = false; alert(e.message); }
  });
  document.getElementById('ap-lista').addEventListener('submit', async ev => {
    ev.preventDefault();
    const f = ev.target, art = f.closest('.ap-item'), nota = f.querySelector('textarea').value.trim();
    if (nota.length < 3) { f.querySelector('.ad-erro').textContent = 'Escreva o que você quer mudar.'; return; }
    f.querySelector('button').disabled = true;
    try { await responde(+art.dataset.id, 'ajuste', nota, art); } catch (e) { f.querySelector('button').disabled = false; f.querySelector('.ad-erro').textContent = e.message; }
  });

  (async () => {
    try {
      const r = await fetch('/api/aprovar?c=' + encodeURIComponent(codigo), { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Link inválido.');
      document.getElementById('ap-titulo').textContent = `Oi, ${j.cliente}!`;
      itens = j.itens; desenha();
    } catch (e) {
      document.getElementById('ap-titulo').textContent = 'Link não encontrado';
      document.getElementById('ap-sub').textContent = e.message + ' Peça um link novo para a Brunna.';
    }
  })();
})();
