// Plano do ano no /admin (veio do "Painel 2027"): metas, calendário, riscos, agência e a projeção do Financeiro.
// Os clientes NÃO ficam aqui: as contas usam os clientes fechados do quadro (valor, dia de pagamento,
// início e vencimento do contrato, "deve renovar"). O resto do plano é um documento salvo em /api/plano.
(() => {
  const MN = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const MF = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const brl = v => 'R$ ' + Math.round(v || 0).toLocaleString('pt-BR');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => { const x = String(v ?? '').replace(/[^\d]/g, ''); return x === '' ? null : +x; };
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  const pad = n => String(n).padStart(2, '0');
  const senha = () => { try { return sessionStorage.getItem('bw-painel') || ''; } catch { return ''; } };

  const PADRAO = () => ({
    ano: 2027, obj: '', goals: [], imgs: [''], mg: {}, trips: [], caixa: { custo: 0 }, riscos: [],
    rotina: [['Semanal', 'Segunda, 30 min', 'Painel e as 3 prioridades da semana'], ['Mensal', 'Até o dia 5', 'Recebimentos, renovações do mês seguinte e caixa'],
      ['Trimestral', 'Mar, jun, set e dez', 'O que manter, parar e dobrar'], ['Anual', 'Dezembro', 'Retrospectiva e planejamento do ano seguinte']],
    meta: { n: 8, preco: 3000, cap: 10, prod: { g: { v: 8, e: 4, p: 12 }, c: { v: 8, e: 0, p: 0 } }, alvo: 20000, piso: 8000, ideal: 10000 },
  });

  let S = null, clientes = [], aba = '', carregando = null, editando = false, editandoRiscos = false;
  let sub = (() => { try { return localStorage.getItem('bw-pl-sub') || 'metas'; } catch { return 'metas'; } })();

  /* ---------- servidor ---------- */
  async function api(metodo, query = '', corpo) {
    const r = await fetch('/api/plano' + query, {
      method: metodo, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + encodeURIComponent(senha()), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || 'Não deu agora. Tenta de novo.');
    return d;
  }
  const aviso = (txt, erro) => {
    const p = $('#pl-salvo'); p.textContent = txt; p.classList.toggle('erro', !!erro); p.classList.add('on');
    clearTimeout(p._t); p._t = setTimeout(() => p.classList.remove('on'), erro ? 5000 : 1800);
  };
  let espera = null;
  function salva() {
    clearTimeout(espera);
    espera = setTimeout(async () => {
      try { await api('PUT', '', { plano: S }); aviso('Salvo ✓'); }
      catch (err) { aviso(err.message, true); }
    }, 900);
  }
  const muda = () => { desenha(); salva(); };

  function completa(p) {
    const d = PADRAO(), s = Object.assign(d, p || {});
    s.meta = Object.assign(PADRAO().meta, p?.meta || {});
    s.meta.prod = Object.assign(PADRAO().meta.prod, p?.meta?.prod || {});
    s.caixa = Object.assign({ custo: 0 }, p?.caixa || {});
    if (!Array.isArray(s.imgs) || !s.imgs.length) s.imgs = [''];
    return s;
  }
  function carrega() {
    if (carregando) return carregando;
    carregando = Promise.all([
      api('GET'),
      (window.bwClientes?.() || Promise.resolve([])).catch(() => []),
    ]).then(([d, lista]) => {
      S = completa(d.plano);
      $('#pl-importa').hidden = !!S.importado;
      clientes = lista || [];
      desenha();
    }).catch(err => aviso(err.message, true)).finally(() => { carregando = null; });
    return carregando;
  }

  /* ---------- contas (iguais às do Painel 2027) ---------- */
  const ANO = () => S.ano || 2027;
  // clientes fechados com cobrança mensal viram a "base" do ano: ini/vence são meses 1-12 do ano (0 = sem data; 13 = depois do ano)
  function base() {
    return clientes.filter(c => c.status === 'fechado' && c.cobranca !== 'avulso' && c.valor).map(c => {
      const [iy, im] = String(c.inicio || '').split('-').map(Number), [fy, fm] = String(c.fim || '').split('-').map(Number);
      if ((iy && iy > ANO()) || (fy && fy < ANO())) return null;
      return { id: c.id, n: c.nome, t: c.tipo === 'captacao' ? 'Captação' : 'Gestão', v: +c.valor || 0, dia: c.dia_pagamento, seg: c.renova === false ? 0 : 1,
        ini: iy === ANO() ? im : 0, vence: !fy ? 0 : fy === ANO() ? fm : 13 };
    }).filter(Boolean);
  }
  let B = [];
  const bOn = (b, m, ren) => m >= ((b.ini || 1) - 1) && (ren || !b.vence || m <= b.vence - 1);
  const gar = m => B.reduce((s, b) => s + (bOn(b, m, false) ? b.v : 0), 0);
  const cntC = m => B.filter(b => bOn(b, m, true)).length;
  const hoje = () => B.filter(b => !b.ini).reduce((s, b) => s + b.v, 0);
  const vencem = m => B.filter(b => b.vence && b.vence - 1 === m);
  const META = () => S.meta.alvo || 1, P = () => S.meta.preco || 1, PISO = () => S.meta.piso || 0, IDEAL = () => S.meta.ideal || 0;
  const need = x => Math.max(0, Math.ceil((META() - x) / P()));
  const tag = (txt, cls = '') => `<span class="pl-tag ${cls}">${esc(txt)}</span>`;

  /* ---------- Financeiro: projeção do ano ---------- */
  function financeiro() {
    $$('.pl-ano').forEach(e => { e.textContent = ANO(); });
    $('#pl-meta-txt').textContent = brl(META());
    $$('[data-meta]').forEach(i => { if (document.activeElement !== i) i.value = S.meta[i.dataset.meta] ?? ''; });
    $$('[data-caixa]').forEach(i => { if (document.activeElement !== i) i.value = S.caixa[i.dataset.caixa] ?? ''; });
    const ativos = B.filter(b => !b.ini);
    $('#pl-hoje').textContent = brl(hoje());
    $('#pl-hoje-nota').textContent = `${plural(ativos.length, 'cliente', 'clientes')} · ${Math.round(hoje() / META() * 100)}% da meta`;
    $('#pl-piso').textContent = `${brl(IDEAL())} · ${brl(PISO())}`;
    const baixo = MN.map((_, m) => m).filter(m => gar(m) < PISO());
    $('#pl-risco').textContent = baixo.length ? plural(baixo.length, 'mês', 'meses') : 'nenhum';
    $('#pl-risco-nota').innerHTML = baixo.length ? `${tag('RISCO ENORME', 'pl-risco')} a partir de ${MF[baixo[0]].toLowerCase()}, se ninguém renovar` : 'tudo acima do piso';
    $('#pl-risco-card').classList.toggle('pl-card-risco', !!baixo.length);

    const rr = []; for (let m = 0; m < 12; m++) { const vc = vencem(m); if (vc.length) rr.push([m, vc]); }
    $('#pl-renov').innerHTML = `<thead><tr><th>Vence em</th><th>Quem</th><th>Valor em jogo</th><th>Mês seguinte, se não renovar</th><th>Risco</th></tr></thead><tbody>` + (rr.length ? rr.map(([m, vc]) => {
      const val = vc.reduce((s, x) => s + x.v, 0), ultimo = m === 11, nx = ultimo ? null : gar(m + 1), grande = !ultimo && nx < PISO();
      const risco = ultimo ? tag('tranquilo') : grande ? tag('RISCO ENORME', 'pl-risco') : nx < IDEAL() ? tag('abaixo do ideal', 'pl-rosa') : vc.length >= 2 ? tag('crítico', 'pl-vermelho') : tag('atenção');
      return `<tr${grande ? ' class="pl-linha-risco"' : ''}><td>${MF[m]}</td><td>${esc(vc.map(x => x.n + (x.seg === 0 ? ' (pode não renovar)' : '')).join(', '))}</td><td>${brl(val)}</td><td>${ultimo ? `já é ${ANO() + 1}` : brl(nx)}</td><td>${risco}</td></tr>`;
    }).join('') : `<tr><td colspan="5" class="pl-vazio">Nenhum contrato vence em ${ANO()}. Preencha o vencimento na ficha de cada cliente fechado.</td></tr>`) + '</tbody>';

    // clientes novos: só onde muda
    const linhas = []; let antes = null, iguais = [];
    for (let m = 0; m < 12; m++) {
      const g = gar(m), n = need(g);
      if (m === 0) linhas.push(`<li><span class="pl-dt">${MN[0]}</span><span class="pl-t"><b>Feche ${plural(n, 'cliente novo', 'clientes novos')}</b><small>Você começa o ano com ${brl(g)} garantido. Faltam ${brl(Math.max(0, META() - g))} pra chegar em ${brl(META())}.</small></span><span class="pl-r">${n}</span></li>`);
      else if (n !== antes) {
        if (iguais.length) linhas.push(`<li class="pl-calmo">${iguais.join(', ')}: nada muda, continua ${plural(antes, 'cliente novo', 'clientes novos')}.</li>`);
        iguais = [];
        const saem = B.filter(b => b.vence && b.vence === m), entram = B.filter(b => b.ini && b.ini - 1 === m), d = n - antes;
        const porque = [saem.length ? `Saem ${saem.map(b => b.n).join(' e ')} (−${brl(saem.reduce((s, b) => s + b.v, 0))})` : '', entram.length ? `Entram ${entram.map(b => b.n).join(' e ')} (+${brl(entram.reduce((s, b) => s + b.v, 0))})` : ''].filter(Boolean).join('. ');
        linhas.push(`<li${d > 0 ? ' class="pl-li-risco"' : ''}><span class="pl-dt">${MN[m]}</span><span class="pl-t"><b>${d > 0 ? `Precisa de mais ${d}` : `Precisa de ${-d} a menos`}</b><small>${esc(porque)}. Total: ${plural(n, 'cliente novo', 'clientes novos')}.${saem.length ? ' Se renovarem, esse aumento não acontece.' : ''}</small></span><span class="pl-r">${d > 0 ? '+' : '−'}${Math.abs(d)}</span></li>`);
      } else iguais.push(MF[m]);
      antes = n;
    }
    if (iguais.length) linhas.push(`<li class="pl-calmo">${iguais.join(', ')}: nada muda, continua ${plural(antes, 'cliente novo', 'clientes novos')}.</li>`);
    $('#pl-novos').innerHTML = linhas.join('');
    $('#pl-novos-total').innerHTML = `Pra ficar na meta o ano todo, mesmo se ninguém renovar: <b>${plural(Math.max(...MN.map((_, m) => need(gar(m)))), 'cliente novo', 'clientes novos')}</b> a ${brl(P())}.`;

    const gr = []; MN.forEach((_, m) => { const g = gar(m); if (g >= IDEAL()) return; const l = gr[gr.length - 1]; if (l && l.g === g && l.e === m - 1) l.e = m; else gr.push({ s: m, e: m, g }); });
    $('#pl-criticos').innerHTML = `<thead><tr><th>Período</th><th>Garantido</th><th>Falta pro ideal</th><th>Novos pro ideal (${brl(IDEAL())})</th><th>Novos pra sair do risco (${brl(PISO())})</th><th>Fechar até</th></tr></thead><tbody>` + (gr.length ? gr.map(x => {
      const grande = x.g < PISO();
      return `<tr${grande ? ' class="pl-linha-risco"' : ''}><td>${x.s === x.e ? MF[x.s] : MF[x.s] + ' a ' + MF[x.e].toLowerCase()} ${grande ? tag('RISCO ENORME', 'pl-risco') : tag('abaixo do ideal', 'pl-rosa')}</td><td>${brl(x.g)}</td><td>${brl(IDEAL() - x.g)}</td><td><b>${Math.ceil((IDEAL() - x.g) / P())}</b></td><td>${grande ? Math.ceil((PISO() - x.g) / P()) : '—'}</td><td>${x.s === 0 ? `dezembro de ${ANO() - 1}` : MF[x.s - 1]}</td></tr>`;
    }).join('') : '<tr><td colspan="6" class="pl-vazio">Nenhum mês abaixo do mínimo ideal.</td></tr>') + '</tbody>';

    $('#pl-caixa').innerHTML = `<thead><tr><th>Mês</th><th>Entra (garantido)</th><th>Custos fixos</th><th>Sobra</th></tr></thead><tbody>` + MN.map((_, m) => {
      const g = gar(m), sobra = g - (S.caixa.custo || 0);
      return `<tr${sobra < 0 ? ' class="pl-linha-risco"' : ''}><td>${MF[m]}</td><td>${brl(g)}</td><td>${brl(S.caixa.custo)}</td><td><b>${brl(sobra)}</b>${sobra < 0 ? ' ' + tag('no vermelho', 'pl-risco') : ''}</td></tr>`;
    }).join('') + '</tbody>';

    const rc = B.slice().sort((a, b) => (+a.dia || 99) - (+b.dia || 99));
    $('#pl-recebe').innerHTML = (rc.length ? rc.map(b => `<li><span class="pl-dt">${b.dia || '—'}<small>${b.dia ? 'todo mês' : 'sem dia'}</small></span><span class="pl-t"><b>${esc(b.n)}</b><small>${b.t}${b.ini ? ` · a partir de ${MF[b.ini - 1].toLowerCase()}` : ''}</small></span><span class="pl-r">${brl(b.v)}</span></li>`).join('')
      + `<li><span class="pl-t"><b>Total por mês</b></span><span class="pl-r">${brl(B.reduce((s, b) => s + b.v, 0))}</span></li>`
      : '<li class="pl-calmo">Nenhum cliente fechado com valor mensal ainda.</li>');
  }

  /* ---------- Plano: metas ---------- */
  function metas() {
    const obj = $('#pl-obj'); if (document.activeElement !== obj) obj.value = S.obj || '';
    $('#pl-obj-meta').textContent = S.obj || 'O ano da agência, mês a mês';
    const tudo = S.goals.flatMap(g => [g.done, ...(g.sub || []).map(x => x[1])]), feitas = tudo.filter(Boolean).length;
    $('#pl-prog').textContent = `${feitas} de ${tudo.length} conquistadas`;
    $('#pl-barra').style.width = (tudo.length ? feitas / tudo.length * 100 : 0) + '%';
    $('#pl-metas').innerHTML = S.goals.length ? S.goals.map((g, i) => editando
      ? `<li><div class="pl-edita"><input data-ge="${i}" value="${esc(g.t)}" maxlength="160" aria-label="Meta"><button type="button" class="ad-excluir" data-gdel="${i}" aria-label="Apagar meta">×</button></div>${(g.sub || []).map((x, j) => `<div class="pl-edita pl-sub-item"><input data-ge="${i}" data-gs="${j}" value="${esc(x[0])}" maxlength="140" aria-label="Item"><button type="button" class="ad-excluir" data-gdel="${i}" data-gsd="${j}" aria-label="Apagar item">×</button></div>`).join('')}<div class="pl-edita pl-sub-item"><button type="button" class="link" data-gsub="${i}">+ item dentro desta meta</button></div></li>`
      : `<li><label class="pl-cb"><input type="checkbox" data-gd="${i}"${g.done ? ' checked' : ''}><span>${esc(g.t)}</span></label>${g.sub && g.sub.length ? `<ul>${g.sub.map((x, j) => `<li><label class="pl-cb"><input type="checkbox" data-gd="${i}" data-gs="${j}"${x[1] ? ' checked' : ''}><span>${esc(x[0])}</span></label></li>`).join('')}</ul>` : ''}</li>`).join('')
      : '<li class="pl-calmo">Nenhuma meta ainda. Clique em “+ Nova meta”.</li>';
    $('#pl-editar').textContent = editando ? 'Pronto' : 'Editar lista';
    const src = S.imgs[0] || '';
    $('#pl-foto').innerHTML = `${src.startsWith('data:image/') ? `<img src="${src}" alt="">` : '<span class="pl-foto-vazia">Sua foto do ano</span>'}<label class="ad-botao">Trocar foto<input type="file" accept="image/*" data-img="0"></label>`;
  }

  /* ---------- Plano: calendário ---------- */
  const fd = s => s.slice(8, 10) + '/' + s.slice(5, 7);
  const naViagem = k => S.trips.find(t => k >= t.a && k <= t.b);
  const viagensDoMes = m => { const a = `${ANO()}-${pad(m + 1)}-01`, b = `${ANO()}-${pad(m + 1)}-31`; return S.trips.filter(t => t.a <= b && t.b >= a); };
  function calendario() {
    const hj = new Date(), hk = `${hj.getFullYear()}-${pad(hj.getMonth() + 1)}-${pad(hj.getDate())}`;
    const aContatar = clientes.filter(c => c.status === 'a-contatar').length;
    const mesProspeccao = hj.getFullYear() === ANO() ? hj.getMonth() : hj.getFullYear() < ANO() ? 0 : -1;
    $('#pl-meses').innerHTML = MN.map((_, m) => {
      const y = ANO(), key = `${y}-${pad(m + 1)}`, primeiro = (new Date(y, m, 1).getDay() + 6) % 7, nd = new Date(y, m + 1, 0).getDate(), ven = {}, auto = [];
      viagensDoMes(m).forEach(t => auto.push({ viagem: 1, t: `Viagem ${t.n}: ${fd(t.a)} a ${fd(t.b)}${t.nota ? '. ' + t.nota : ''}` }));
      const comecam = B.filter(b => b.ini && b.ini - 1 === m); if (comecam.length) auto.push(`Começa: ${comecam.map(b => b.n).join(', ')}`);
      const vc = vencem(m); if (vc.length) auto.push(`Renovar: ${vc.map(x => x.n).join(', ')}`);
      B.forEach(b => { if (b.vence === m + 1 && b.dia) ven[Math.min(b.dia, nd)] = 1; });
      if (m === mesProspeccao && aContatar) auto.push(`Abordar ${plural(aContatar, 'contato', 'contatos')} de “A abordar” no quadro`);
      const g = gar(m);
      if (g < PISO()) auto.push(`Risco enorme: garantido ${brl(g)}, abaixo do piso de ${brl(PISO())}`);
      else if (g < IDEAL()) auto.push(`Atenção: garantido ${brl(g)}, abaixo do mínimo ideal de ${brl(IDEAL())}`);
      const prox = m < 11 ? vencem(m + 1) : [];
      if (prox.length) auto.push(`Prospectar ${plural(prox.length, 'cliente novo', 'clientes novos')} (em ${MF[m + 1].toLowerCase()} ${prox.length > 1 ? 'vencem' : 'vence'} ${prox.map(x => x.n).join(', ')})`);
      let dias = '<span></span>'.repeat(primeiro);
      for (let d = 1; d <= nd; d++) {
        const k = `${key}-${pad(d)}`, c = [];
        if ((primeiro + d - 1) % 7 === 0) c.push('seg');
        if (naViagem(k)) c.push('viagem');
        if (ven[d]) c.push('vence');
        if (k === hk) c.push('hoje');
        dias += `<span class="${c.join(' ')}">${d}</span>`;
      }
      const meus = S.mg[key] || [];
      return `<article class="ad-card pl-mes"><p class="pl-mes-nome"><span>${MF[m]}</span><small>${y}</small></p>
        <div class="pl-sem">${['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div><div class="pl-dias">${dias}</div>
        <ul class="pl-pend">${auto.map(t => t.viagem ? `<li class="pl-auto pl-auto-viagem">${esc(t.t)}</li>` : `<li class="pl-auto">${esc(t)}</li>`).join('')}${meus.map((t, i) => `<li class="pl-minha"><label class="pl-cb"><input type="checkbox" data-mgc="${key}|${i}"${t[1] ? ' checked' : ''}><span>${esc(t[0])}</span></label><button type="button" class="ad-excluir" data-mgd="${key}|${i}" aria-label="Apagar">×</button></li>`).join('')}</ul>
        <form class="pl-add pl-add-mes" data-mga="${key}"><input maxlength="120" placeholder="Nova meta ou pendência" aria-label="Nova pendência de ${MF[m]}"><button type="submit" class="ad-botao" aria-label="Adicionar">+</button></form></article>`;
    }).join('');
    $('#pl-viagens').innerHTML = S.trips.length ? S.trips.map((t, i) => `<li><span class="pl-t"><b>${esc(t.n)}</b><small>${fd(t.a)}/${t.a.slice(0, 4)} a ${fd(t.b)}/${t.b.slice(0, 4)}${t.nota ? ' · ' + esc(t.nota) : ''}</small></span><button type="button" class="ad-excluir" data-tdel="${i}" aria-label="Apagar viagem">×</button></li>`).join('') : '<li class="pl-calmo">Nenhuma viagem marcada.</li>';
  }

  /* ---------- Plano: riscos ---------- */
  const NIVEL = { alta: 'pl-vermelho', alto: 'pl-vermelho', média: 'pl-rosa', médio: 'pl-rosa', baixa: '', baixo: '' };
  const opcoes = (lista, v) => lista.map(x => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('');
  function riscos() {
    $('#pl-riscos-editar').textContent = editandoRiscos ? 'Pronto' : 'Editar riscos';
    $('#pl-risco-novo').hidden = !editandoRiscos;
    $('#pl-riscos').innerHTML = `<thead><tr><th>Risco</th><th>Chance</th><th>Impacto</th><th>Como prevenir</th><th>Plano B</th>${editandoRiscos ? '<th></th>' : ''}</tr></thead><tbody>` + (S.riscos.length ? S.riscos.map((r, i) => editandoRiscos
      ? `<tr><td><textarea data-r="${i}" data-k="0" rows="2" maxlength="200" aria-label="Risco">${esc(r[0])}</textarea></td><td><select data-r="${i}" data-k="1" aria-label="Chance">${opcoes(['baixa', 'média', 'alta'], r[1])}</select></td><td><select data-r="${i}" data-k="2" aria-label="Impacto">${opcoes(['baixo', 'médio', 'alto'], r[2])}</select></td><td><textarea data-r="${i}" data-k="3" rows="2" maxlength="300" aria-label="Como prevenir">${esc(r[3])}</textarea></td><td><textarea data-r="${i}" data-k="4" rows="2" maxlength="300" aria-label="Plano B">${esc(r[4])}</textarea></td><td><button type="button" class="ad-excluir" data-rdel="${i}" aria-label="Apagar risco">×</button></td></tr>`
      : `<tr><td>${esc(r[0])}</td><td>${tag(r[1], NIVEL[r[1]])}</td><td>${tag(r[2], NIVEL[r[2]])}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td></tr>`).join('')
      : `<tr><td colspan="${editandoRiscos ? 6 : 5}" class="pl-vazio">Nenhum risco anotado.</td></tr>`) + '</tbody>';
    $('#pl-rotina').innerHTML = S.rotina.map(r => `<div class="pl-rotina-item"><p class="ad-rotulo">${esc(r[0])}</p><h4>${esc(r[1])}</h4><p>${esc(r[2])}</p></div>`).join('');
  }

  /* ---------- Plano: agência ---------- */
  function agencia() {
    $('#pl-cap-txt').textContent = S.meta.cap;
    $$('[data-prod]').forEach(i => { const [a, b] = i.dataset.prod.split('.'); if (document.activeElement !== i) i.value = S.meta.prod[a][b]; });
    const pr = S.meta.prod;
    $('#pl-capacidade').innerHTML = `<thead><tr><th>Mês</th><th>Clientes ativos</th><th>Vídeos</th><th>Estáticos</th><th>Programações</th></tr></thead><tbody>` + MN.map((_, m) => {
      const cap = B.filter(b => b.t !== 'Gestão' && bOn(b, m, true)).length, t = cntC(m), g = t - cap, passou = t > S.meta.cap;
      return `<tr${passou ? ' class="pl-linha-risco"' : ''}><td>${MF[m]}</td><td>${t}/${S.meta.cap}${passou ? ' ' + tag('acima do limite', 'pl-risco') : ''}</td><td>${g * pr.g.v + cap * pr.c.v}</td><td>${g * pr.g.e}</td><td>${g * pr.g.p}</td></tr>`;
    }).join('') + '</tbody>';
  }

  function desenha() {
    if (!S) return;
    B = base();
    if (aba === 'financeiro') financeiro();
    if (aba === 'plano') {
      $$('.pl-sub [data-sub]').forEach(b => b.setAttribute('aria-selected', b.dataset.sub === sub));
      $$('.pl-parte').forEach(p => { p.hidden = p.dataset.parte !== sub; });
      ({ metas, calendario, riscos, agencia })[sub]?.();
    }
  }

  /* ---------- foto ---------- */
  function foto(arquivo) {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 900 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        S.imgs = [c.toDataURL('image/jpeg', .78)]; muda();
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(arquivo);
  }

  /* ---------- trazer o arquivo do Painel 2027 ---------- */
  const ETAPA = { 'A abordar': 'a-contatar', Abordado: 'abordado', Conversando: 'conversando', 'Proposta enviada': 'proposta', Fechou: 'fechado', 'Não agora': 'perdido' };
  $('#pl-arquivo').addEventListener('change', async ev => {
    const arq = ev.target.files[0]; ev.target.value = '';
    if (!arq) return;
    const msg = $('#pl-importa-msg');
    try {
      const html = await arq.text();
      const m = html.match(/<script id="st" type="application\/json">([\s\S]*?)<\/script>/);
      if (!m) throw new Error('Esse arquivo não parece o Painel 2027.');
      const p = JSON.parse(m[1]);
      const ano = 2027, mesAno = n => n >= 1 && n <= 12 ? `${ano}-${pad(n)}` : null;
      const lista = [
        ...(p.base || []).map(b => ({ nome: b.n, status: 'fechado', valor: b.v, cobranca: 'mensal', tipo: b.t === 'Captação' ? 'captacao' : 'gestao',
          servico: b.t === 'Captação' ? 'Captação audiovisual' : 'Gestão de redes sociais', dia_pagamento: b.dia, inicio: mesAno(+b.ini), fim: mesAno(+b.vence), renova: b.seg !== 0 })),
        ...(p.leads || []).map(l => ({ nome: l.n, status: ETAPA[l.s] || 'a-contatar', nicho: l.ni || '', proximo_passo: l.o || '' })),
      ];
      msg.textContent = 'Trazendo…';
      const plano = Object.assign({}, p, { ano, importado: true });
      const r = await api('POST', '?acao=importar', { plano, clientes: lista });
      msg.textContent = `Pronto: ${plural(r.criados, 'cliente entrou', 'clientes entraram')} no quadro${r.pulados ? ` (${r.pulados} já estavam lá)` : ''}.`;
      await window.bwClientesRecarrega?.();
      await carrega();
      aviso('Painel 2027 importado ✓');
    } catch (err) { msg.textContent = err.message; }
  });

  /* ---------- edição ---------- */
  const raiz = ev => ev.target.closest('.pl');
  document.addEventListener('change', ev => {
    if (!raiz(ev) || !S) return;
    const t = ev.target, ds = t.dataset;
    if (ds.img !== undefined && t.files?.[0]) return foto(t.files[0]);
    if (t.id === 'pl-obj') { S.obj = t.value.trim().slice(0, 200); return muda(); }
    if (ds.gd !== undefined) { const g = S.goals[+ds.gd]; if (ds.gs !== undefined) g.sub[+ds.gs][1] = t.checked ? 1 : 0; else g.done = t.checked ? 1 : 0; return muda(); }
    if (ds.ge !== undefined) { const g = S.goals[+ds.ge]; if (ds.gs !== undefined) g.sub[+ds.gs][0] = t.value.slice(0, 140); else g.t = t.value.slice(0, 160); return salva(); }
    if (ds.mgc) { const [k, i] = ds.mgc.split('|'); S.mg[k][+i][1] = t.checked ? 1 : 0; return muda(); }
    if (ds.r !== undefined) { S.riscos[+ds.r][+ds.k] = t.value.slice(0, 300); return salva(); }
    if (ds.meta) { const v = num(t.value); if (v !== null && (v > 0 || ds.meta === 'piso')) S.meta[ds.meta] = v; return muda(); }
    if (ds.caixa) { S.caixa[ds.caixa] = num(t.value) ?? 0; return muda(); }
    if (ds.prod) { const [a, b] = ds.prod.split('.'); S.meta.prod[a][b] = num(t.value) ?? 0; return muda(); }
  });
  document.addEventListener('click', ev => {
    if (!raiz(ev) || !S) return;
    const q = s => ev.target.closest(s); let b;
    if ((b = q('[data-sub]'))) { sub = b.dataset.sub; try { localStorage.setItem('bw-pl-sub', sub); } catch {} return desenha(); }
    if (q('#pl-editar')) { editando = !editando; return metas(); }
    if (q('#pl-nova-meta')) { S.goals.push({ t: 'Nova meta', done: 0, sub: [] }); editando = true; muda(); return $(`[data-ge="${S.goals.length - 1}"]`)?.select(); }
    if ((b = q('[data-gdel]'))) { const g = S.goals[+b.dataset.gdel]; if (b.dataset.gsd !== undefined) g.sub.splice(+b.dataset.gsd, 1); else S.goals.splice(+b.dataset.gdel, 1); return muda(); }
    if ((b = q('[data-gsub]'))) { (S.goals[+b.dataset.gsub].sub ||= []).push(['Novo item', 0]); return muda(); }
    if ((b = q('[data-mgd]'))) { const [k, i] = b.dataset.mgd.split('|'); S.mg[k].splice(+i, 1); if (!S.mg[k].length) delete S.mg[k]; return muda(); }
    if ((b = q('[data-tdel]'))) { S.trips.splice(+b.dataset.tdel, 1); return muda(); }
    if (q('#pl-riscos-editar')) { editandoRiscos = !editandoRiscos; return riscos(); }
    if (q('#pl-risco-novo')) { S.riscos.push(['Novo risco', 'média', 'médio', '', '']); return muda(); }
    if ((b = q('[data-rdel]'))) { S.riscos.splice(+b.dataset.rdel, 1); return muda(); }
  });
  document.addEventListener('submit', ev => {
    if (!raiz(ev) || !S) return;
    const f = ev.target;
    if (f.id === 'pl-viagem-add') {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      if (!d.n.trim() || !d.a || !d.b) return;
      const [a, b] = d.a <= d.b ? [d.a, d.b] : [d.b, d.a];
      S.trips.push({ n: d.n.trim().slice(0, 40), a, b, nota: (d.nota || '').trim().slice(0, 120) });
      S.trips.sort((x, y) => x.a.localeCompare(y.a));
      f.reset(); return muda();
    }
    if (f.dataset.mga) {
      ev.preventDefault();
      const i = f.querySelector('input'), t = i.value.trim(); if (!t) return;
      (S.mg[f.dataset.mga] ||= []).push([t.slice(0, 120), 0]);
      muda();
      $(`[data-mga="${f.dataset.mga}"] input`)?.focus();
    }
  });

  document.addEventListener('ad-aba', ev => {
    aba = ev.detail;
    if (!senha() || !['financeiro', 'plano'].includes(aba)) return;
    if (!S) carrega(); else desenha();
  });
  document.addEventListener('bw-clientes', ev => { clientes = ev.detail; if (S) requestAnimationFrame(desenha); });
})();
