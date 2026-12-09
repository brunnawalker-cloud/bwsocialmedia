// Página do cliente (/aprovar?c=código): primeiro o calendário do mês, depois aprova post por post (roteiro ou conteúdo pronto). Sem senha.
// Com ?previa=1 dentro do painel da equipe, mostra os dados que o painel passar e não envia nada.
(() => {
  const q = new URLSearchParams(location.search);
  const codigo = q.get('c') || '';
  const previa = q.get('previa') === '1' && window.parent !== window;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const quando = (d, h) => {
    if (!d) return '';
    const x = new Date(d + 'T12:00:00');
    return x.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) + (h ? ` · ${h}` : '');
  };
  const idDrive = u => (String(u || '').match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{6,})/) || [])[1];
  const treme = () => { try { navigator.vibrate && navigator.vibrate(12); } catch {} };

  let itens = [], fila = [], pos = 0, revendo = false;   // revendo: tudo respondido e a pessoa voltou num conteúdo
  const resp = {};              // id → { acao, nota }
  const antes = {};             // id → resposta anterior, enquanto ela está mudando
  const atual = () => itens.find(i => i.id === fila[pos]);
  const faltam = () => fila.filter(id => !resp[id]);

  function toque(t) { const e = $('#ap-toque'); e.textContent = t; e.classList.add('mostra'); clearTimeout(toque.t); toque.t = setTimeout(() => e.classList.remove('mostra'), 1800); }

  const doisN = n => String(n).padStart(2, '0');
  const quandoCurto = (d, h) => {
    if (!d) return 'Data a confirmar';
    const x = new Date(d + 'T12:00:00'), dia = x.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
    const hora = h ? ' · ' + String(h).replace(/^0?(\d{1,2}):00$/, '$1h') : '';
    return dia.charAt(0).toUpperCase() + dia.slice(1) + ' ' + x.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + hora;
  };
  const mesTag = d => { if (!d) return ''; const t = new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '').replace(' de ', ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
  const fmt = t => esc(t).replace(/\[([^\]\n]{1,240})\]/g, '<b>[$1]</b>');
  // o roteiro às vezes vem num bloco só, com "Legenda:" e "Gravação:" dentro: separa para ficar igual ao cronograma
  function partesRoteiro(i) {
    let r = String(i.roteiro || '').replace(/\r/g, '').trim(), legenda = String(i.legenda || '').trim(), grav = String(i.gravacao || '').trim();
    const marcas = [...r.matchAll(/(^|\s)(Legenda|Grava[çc][ãa]o):\s*/g)];
    if (marcas.length) {
      marcas.forEach((m, k) => {
        const t = r.slice(m.index + m[0].length, k + 1 < marcas.length ? marcas[k + 1].index : r.length).trim();
        if (/^Legenda$/.test(m[2])) { if (!legenda) legenda = t; } else if (!grav) grav = t; else if (!grav.includes(t)) grav += ' ' + t;
      });
      r = r.slice(0, marcas[0].index).trim();
    }
    // cada item numerado (1 · …) e o CTA numa linha
    r = r.replace(/[ \t]+(\d{1,2}\s*·\s)/g, '\n$1').replace(/[ \t]+(CTA\s*:)/g, '\n$1');
    const linhas = r.split(/\n+/).map(x => x.trim()).filter(Boolean);
    return { linhas, legenda, grav };
  }

  function cartao(i) {
    const r = resp[i.id], d = idDrive(i.video_url);
    const midia = d
      ? `<iframe class="ap-player" src="https://drive.google.com/file/d/${esc(d)}/preview" allow="autoplay; fullscreen" allowfullscreen loading="lazy" title="Vídeo: ${esc(i.titulo)}"></iframe>
         <a class="ap-abrir" href="${esc(i.video_url)}" target="_blank" rel="noopener noreferrer">Não abriu? Assistir no Drive</a>`
      : i.video_url ? `<a class="ap-video" href="${esc(i.video_url)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Assistir</a>` : '';
    const artes = (i.links || []).filter(l => l.url !== i.video_url).map(l => `<a class="ap-abrir ap-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.nome || (l.tipo === 'arte' ? 'Ver a arte' : 'Abrir no Drive'))} ↗</a>`).join('');
    const { linhas, legenda, grav } = partesRoteiro(i);
    const n = fila.indexOf(i.id), tag = `${i.fase === 'roteiro' ? 'Roteiro' : 'Post'} ${doisN(n >= 0 ? n + 1 : 1)}`;
    const meta = [['Formato', i.formato], ['Modelo', i.modelo], ['Intenção', i.intencao]].filter(x => x[1]).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
    const roteiro = !i.video_url && linhas.length ? `<div class="ap-rot"><p class="ap-rotulo">Roteiro</p>${linhas.map((l, k) =>
      `<p class="${k === 0 && /^["“'‘]|^Gancho\s*:/i.test(l) ? 'gancho' : ''}">${fmt(l)}</p>`).join('')}</div>` : '';
    const leg = legenda || grav ? `<p class="ap-leg">${legenda ? `<b>Legenda:</b> <mark>${fmt(legenda)}</mark>` : ''}${grav ? ` <i>Gravação: ${fmt(grav)}</i>` : ''}</p>` : '';
    const mudar = i.etapa === 'programado' ? '' : '<button type="button" class="ap-mudar" data-mudar>Mudar minha resposta</button>';
    const status = !r ? (antes[i.id] ? '<button type="button" class="ap-mudar" data-desiste>Deixar como estava</button>' : '') : r.acao === 'aprovar'
      ? `<p class="ap-status ok">${i.etapa === 'programado' ? 'Aprovado e programado ✓' : i.fase === 'roteiro' ? 'Roteiro aprovado ✓' : 'Aprovado ✓'}</p>${mudar}`
      : `<p class="ap-status aj">Ajuste enviado para a equipe${r.nota ? `<small>“${esc(r.nota)}”</small>` : ''}</p>${mudar}`;
    return `<article class="ap-item ap-ficha entra" data-id="${i.id}">
      <div class="ap-tags"><span>${tag}</span>${i.data ? `<span>${esc(mesTag(i.data))}</span>` : ''}</div>
      <h2>${esc(i.titulo)}</h2>
      <p class="ap-quando">${esc(quandoCurto(i.data, i.hora))}</p>
      ${meta ? `<dl class="ap-meta">${meta}</dl>` : ''}
      ${midia}
      ${artes ? `<div class="ap-links">${artes}</div>` : ''}
      ${roteiro}${leg}
      ${status}
      <button type="button" class="ap-tudo ap-vercal" data-cal>↑ Voltar ao calendário</button>
    </article>`;
  }

  function desenha() {
    const total = fila.length, feitos = total - faltam().length;
    $('#ap-barra').hidden = !total;
    $('#ap-barra i').style.width = total ? (feitos / total * 100) + '%' : '0';
    const f = faltam().length;
    $('#ap-sub').textContent = !total ? (cal.length ? 'Nada para aprovar agora. Veja abaixo o que vai ao ar em cada dia.' : 'Tudo em dia por aqui. Quando tiver conteúdo novo, ele aparece neste link.')
      : f ? `${f} post${f === 1 ? '' : 's'} para aprovar. Veja o calendário e depois aprove um por um, aqui embaixo.` : 'Tudo respondido. Obrigada!';
    $('#ap-aprovar').hidden = !total; $('#ap-ir').hidden = !f;

    $('#ap-pontos').innerHTML = total > 1 ? fila.map((id, n) => {
      const r = resp[id];
      return `<button type="button" data-ir="${n}" class="${r ? (r.acao === 'aprovar' ? 'ok' : 'aj') : ''}" aria-current="${n === pos && (f || revendo) ? 'true' : 'false'}" aria-label="Conteúdo ${n + 1}${r ? (r.acao === 'aprovar' ? ', aprovado' : ', ajuste pedido') : ''}">${r ? (r.acao === 'aprovar' ? '✓' : '✎') : n + 1}</button>`;
    }).join('') : '';

    const fim = total && !f && !revendo;
    if (!total) $('#ap-palco').innerHTML = '';
    else if (fim) {
      const ok = fila.filter(id => resp[id].acao === 'aprovar').length, aj = total - ok;
      $('#ap-palco').innerHTML = `<div class="ap-fim"><span class="ap-check"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
        <h2>Prontinho!</h2>
        <p>${ok ? `Você aprovou ${ok} conteúdo${ok === 1 ? '' : 's'}` : ''}${ok && aj ? ' e ' : ''}${aj ? `${ok ? 'pediu' : 'Você pediu'} ajuste em ${aj}` : ''}. A equipe já recebeu.</p>
        <button type="button" class="ap-mudar" data-rever>Rever os posts ou mudar uma resposta</button></div>`;
    } else $('#ap-palco').innerHTML = cartao(atual()) + (!f ? '<button type="button" class="ap-tudo" data-resumo>Ver o resumo</button>' : '');

    const pend = !fim && total && !resp[fila[pos]];
    temAcao = !!pend; $('#ap-acoes').hidden = !(temAcao && vendoPalco);
    const tudo = $('#ap-tudo');
    tudo.hidden = f < 2; tudo.classList.remove('confirma'); tudo.textContent = `Aprovar todos os ${f} de uma vez`;

    const antigos = itens.filter(i => !fila.includes(i.id));
    const det = $('#ap-feitos');
    det.hidden = !antigos.length;
    det.querySelector('summary').textContent = `Aprovados recentemente (${antigos.length})`;
    det.querySelector('ul').innerHTML = antigos.map(i => `<li>${esc(i.titulo)}<span>${i.fase === 'roteiro' ? 'roteiro aprovado' : i.etapa === 'programado' ? 'programado' : 'aprovado'} ✓</span></li>`).join('');
  }

  // ——— calendário do mês: só o que vai ao ar em cada dia (sem status nem pendências) ———
  let cal = [], mesCal = null;
  const doisDig = n => String(n).padStart(2, '0');
  const chaveMes = x => `${x.a}-${doisDig(x.m + 1)}`;
  const hojeCal = () => { const d = new Date(); return `${d.getFullYear()}-${doisDig(d.getMonth() + 1)}-${doisDig(d.getDate())}`; };
  function poeCal(lista) {
    cal = (Array.isArray(lista) ? lista : []).filter(c => c && /^\d{4}-\d{2}-\d{2}$/.test(c.data || '')).sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
    if (!mesCal) {
      const h = hojeCal(), prox = cal.find(c => c.data >= h.slice(0, 8) + '01');
      const base = prox && prox.data.slice(0, 7) > h.slice(0, 7) && !cal.some(c => c.data.startsWith(h.slice(0, 7))) ? prox.data : h;
      mesCal = { a: +base.slice(0, 4), m: +base.slice(5, 7) - 1 };
    }
    desenhaCal();
  }
  function limitesCal() {
    const h = hojeCal().slice(0, 7), meses = cal.map(c => c.data.slice(0, 7));
    return { min: [h, ...meses].sort()[0], max: [h, ...meses].sort().pop() };
  }
  function desenhaCal() {
    const sec = $('#ap-cal'); sec.hidden = !cal.length;
    if (!cal.length) return;
    const pre = chaveMes(mesCal), hoje = hojeCal(), { min, max } = limitesCal();
    const doMes = cal.filter(c => c.data.startsWith(pre)), porDia = {};
    doMes.forEach(c => { (porDia[c.data] = porDia[c.data] || []).push(c); });
    $('#ap-cal-mes').textContent = new Date(mesCal.a, mesCal.m, 15).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(/^./, l => l.toUpperCase());
    $('#ap-cal-ant').disabled = pre <= min; $('#ap-cal-prox').disabled = pre >= max;
    const vazio = new Date(mesCal.a, mesCal.m, 1).getDay(), dias = new Date(mesCal.a, mesCal.m + 1, 0).getDate();
    let g = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map(d => `<span>${d}</span>`).join('') + '<button type="button" disabled></button>'.repeat(vazio);
    for (let d = 1; d <= dias; d++) {
      const k = `${pre}-${doisDig(d)}`, n = (porDia[k] || []).length;
      g += `<button type="button" class="${n ? 'tem' : ''}${k === hoje ? ' hoje' : ''}" ${n ? `data-dia="${k}"` : 'tabindex="-1"'}>${d}${n ? `<i>${'<b></b>'.repeat(Math.min(n, 3))}</i>` : ''}</button>`;
    }
    $('#ap-cal-grade').innerHTML = g;
    $('#ap-cal-lista').innerHTML = Object.entries(porDia).map(([k, itens]) => {
      const d = new Date(k + 'T12:00:00');
      return `<li id="dia-${k}" class="${k < hoje ? 'passou' : ''}"><time datetime="${k}">${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}<b>${d.getDate()}</b></time><div>${itens.map(i => {
        const n = fila.indexOf(i.id), r = n >= 0 ? resp[i.id] : null;
        const ver = n >= 0 ? `<em class="ap-ler ${r ? (r.acao === 'aprovar' ? 'ok' : 'aj') : ''}">${r ? (r.acao === 'aprovar' ? 'Aprovado ✓ · ver' : 'Ajuste pedido · ver') : 'Ler e aprovar →'}</em>` : '';
        const tag = n >= 0 ? 'button' : 'p';
        return `<${tag} ${n >= 0 ? `type="button" class="ap-cal-post" data-ir="${n}"` : ''}>${i.formato ? `<span class="ap-selo">${esc(i.formato)}</span>` : ''}<span>${esc(i.titulo)}</span>${i.hora ? `<small>${esc(i.hora)}</small>` : ''}${ver}</${tag}>`;
      }).join('')}</div></li>`;
    }).join('') || '<li class="ap-cal-vazio" style="display:block">Nada no calendário deste mês ainda.</li>';
  }
  $('#ap-cal-ant').addEventListener('click', () => { mesCal = mesCal.m ? { a: mesCal.a, m: mesCal.m - 1 } : { a: mesCal.a - 1, m: 11 }; desenhaCal(); });
  $('#ap-cal-prox').addEventListener('click', () => { mesCal = mesCal.m === 11 ? { a: mesCal.a + 1, m: 0 } : { a: mesCal.a, m: mesCal.m + 1 }; desenhaCal(); });
  // tocar no dia abre o roteiro daquele dia (se não tiver nada para ler, só mostra na lista)
  $('#ap-cal-lista').addEventListener('click', ev => { const b = ev.target.closest('[data-ir]'); if (b) vai(+b.dataset.ir); });
  $('#ap-cal-grade').addEventListener('click', ev => {
    const b = ev.target.closest('[data-dia]'); if (!b) return;
    const n = fila.findIndex(id => (itens.find(i => i.id === id) || {}).data === b.dataset.dia);
    if (n >= 0) return vai(n);
    const li = document.getElementById('dia-' + b.dataset.dia); if (!li) return;
    li.scrollIntoView({ behavior: 'smooth', block: 'center' }); li.classList.remove('pisca'); void li.offsetWidth; li.classList.add('pisca');
  });
  // volta para a página: pega o calendário de novo (a equipe pode ter mudado)
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || previa || !codigo) return;
    try { const r = await fetch('/api/aprovar?c=' + encodeURIComponent(codigo), { cache: 'no-store' }); if (r.ok) poeCal((await r.json()).calendario); } catch {}
  });

  // os botões Aprovar/Ajustar só aparecem quando o post está na tela (enquanto vê o calendário, não)
  let temAcao = false, vendoPalco = false;
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { vendoPalco = es.some(e => e.isIntersecting); $('#ap-acoes').hidden = !(temAcao && vendoPalco); }).observe($('#ap-palco'));
  else vendoPalco = true;
  const irAprovar = () => $('#ap-aprovar').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('#ap-ir').addEventListener('click', irAprovar);
  function vai(n) { revendo = !faltam().length; pos = Math.max(0, Math.min(fila.length - 1, n)); desenha(); desenhaCal(); irAprovar(); }
  function proximo() {
    const f = faltam(); if (!f.length) { revendo = false; return desenha(); }
    const depois = fila.slice(pos + 1).find(id => !resp[id]) ?? f[0];
    vai(fila.indexOf(depois));
  }

  async function envia(id, acao, nota) {
    if (previa) return;
    const r = await fetch('/api/aprovar?c=' + encodeURIComponent(codigo), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, acao, nota }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok && r.status !== 409) throw new Error(j.erro || 'Não deu agora. Tenta de novo.');
  }
  async function responde(acao, nota = '') {
    const i = atual(); if (!i || resp[i.id]) return;
    $$('#ap-acoes button, #ap-form button').forEach(b => { b.disabled = true; });
    try {
      await envia(i.id, acao, nota);
      resp[i.id] = { acao, nota }; delete antes[i.id]; treme();
      const art = $('.ap-item'); if (art) { art.classList.remove('entra'); art.classList.add(acao === 'aprovar' ? 'vai-ok' : 'vai-aj'); }
      toque(acao === 'aprovar' ? 'Aprovado ✓' : 'Ajuste enviado');
      fechaFolha();
      setTimeout(proximo, art ? 380 : 0);
      return true;
    } catch (e) { toque(e.message); $('#ap-erro').textContent = e.message; }
    finally { $$('#ap-acoes button, #ap-form button').forEach(b => { b.disabled = false; }); }
  }

  // ajuste: folha que sobe de baixo
  const chips = () => $$('#ap-chips button');
  function abreFolha() { $('#ap-folha').hidden = false; $('#ap-erro').textContent = ''; }
  function fechaFolha() { $('#ap-folha').hidden = true; $('#ap-nota').value = ''; chips().forEach(b => b.setAttribute('aria-pressed', 'false')); }
  $('#ap-chips').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); });
  $('#ap-volta').addEventListener('click', fechaFolha);
  $('#ap-folha').addEventListener('click', ev => { if (ev.target.id === 'ap-folha') fechaFolha(); });
  addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#ap-folha').hidden) fechaFolha(); });
  $('#ap-form').addEventListener('submit', ev => {
    ev.preventDefault();
    const marcados = chips().filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);
    const texto = $('#ap-nota').value.trim();
    const nota = [marcados.length ? 'Mudar: ' + marcados.join(', ') : '', texto].filter(Boolean).join(' — ');
    if (nota.length < 3) { $('#ap-erro').textContent = 'Marque o que mudar ou escreva com suas palavras.'; return; }
    responde('ajuste', nota);
  });

  $('#ap-acoes').addEventListener('click', ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    if (b.dataset.acao === 'ajuste') abreFolha(); else responde('aprovar');
  });
  $('#ap-pontos').addEventListener('click', ev => { const b = ev.target.closest('[data-ir]'); if (b) vai(+b.dataset.ir); });
  $('#ap-palco').addEventListener('click', ev => {
    if (ev.target.closest('[data-resumo]')) { revendo = false; return desenha(); }
    if (ev.target.closest('[data-rever]')) { revendo = true; return vai(0); }
    if (ev.target.closest('[data-cal]')) return $('#ap-cal').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const i = atual();
    if (i && ev.target.closest('[data-mudar]')) { antes[i.id] = resp[i.id]; delete resp[i.id]; revendo = true; desenha(); toque('Escolha de novo: Aprovar ou Ajustar'); return; }
    if (i && ev.target.closest('[data-desiste]')) { resp[i.id] = antes[i.id]; delete antes[i.id]; desenha(); return; }
    const m = ev.target.closest('.ap-mais'); if (!m) return;
    m.parentElement.classList.remove('curto'); m.remove();
  });
  $('#ap-tudo').addEventListener('click', async ev => {
    const b = ev.currentTarget;
    if (!b.classList.contains('confirma')) { b.classList.add('confirma'); b.textContent = `Toque de novo para aprovar os ${faltam().length}`; setTimeout(() => desenha(), 4000); return; }
    b.disabled = true;
    try { for (const id of faltam()) { await envia(id, 'aprovar', ''); resp[id] = { acao: 'aprovar', nota: '' }; } treme(); desenha(); }
    catch (e) { toque(e.message); desenha(); }
    finally { b.disabled = false; }
  });

  // arrastar o cartão para o lado troca de conteúdo
  let x0 = null;
  $('#ap-palco').addEventListener('touchstart', ev => { x0 = ev.touches[0].clientX; }, { passive: true });
  $('#ap-palco').addEventListener('touchend', ev => {
    if (x0 === null) return; const dx = ev.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 70) vai(pos + (dx < 0 ? 1 : -1));
  }, { passive: true });

  function comeca(j) {
    $('#ap-titulo').textContent = `Oi, ${j.cliente}!`;
    itens = j.itens || [];
    // espera resposta: conteúdo pronto mandado para ele, ou roteiro do mês ainda não aprovado; na ordem do calendário
    // todos os posts entram (os já respondidos também, para ela poder rever e mudar a resposta), na ordem do calendário
    fila = itens.slice().sort((a, b) => String(a.data || '9').localeCompare(String(b.data || '9')) || String(a.hora || '').localeCompare(String(b.hora || ''))).map(i => i.id);
    for (const k in resp) delete resp[k];
    for (const k in antes) delete antes[k];
    itens.forEach(i => {
      if (i.etapa === 'ajuste') resp[i.id] = { acao: 'ajuste', nota: i.ajuste || '' };
      else if (['aprovado', 'programado'].includes(i.etapa) || (i.fase === 'roteiro' && i.roteiro_ok)) resp[i.id] = { acao: 'aprovar', nota: '' };
    });
    const f = faltam(); pos = f.length ? fila.indexOf(f[0]) : 0; revendo = false;
    poeCal(j.calendario); desenha();
  }

  async function carrega() {
    const r = await fetch('/api/aprovar?c=' + encodeURIComponent(codigo), { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Link inválido.');
    comeca(j);
  }
  $('#ap-atualiza').addEventListener('click', async ev => {
    if (previa) return;
    const b = ev.currentTarget; b.disabled = true; b.classList.add('gira');
    try { await carrega(); toque('Página atualizada'); scrollTo({ top: 0, behavior: 'smooth' }); }
    catch { location.reload(); }
    finally { b.disabled = false; b.classList.remove('gira'); }
  });

  (async () => {
    if (previa) {
      $('#ap-previa').hidden = false;
      try { comeca(window.parent.bwPreviaAprovar()); } catch { $('#ap-sub').textContent = 'Não deu para montar a prévia.'; }
      return;
    }
    try { await carrega(); } catch (e) {
      $('#ap-titulo').textContent = 'Link não encontrado';
      $('#ap-sub').textContent = e.message + ' Peça um link novo para a Brunna.';
    }
  })();
})();
