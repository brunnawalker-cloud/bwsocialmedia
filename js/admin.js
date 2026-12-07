// Painel da Brunna (/admin). Lê /api/admin com a senha do painel e desenha os blocos.
// Gráficos em SVG puro (sem biblioteca), com as cores da marca (vinho e rosé).
(() => {
  const ns = 'http://www.w3.org/2000/svg';
  const fuso = { timeZone: 'America/Sao_Paulo' };
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = n => Math.round(n).toLocaleString('pt-BR');
  const brl = n => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  const tempo = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${String(s % 60).padStart(2, '0')}s`; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const svg = (tag, at = {}) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; };
  const ease = t => 1 - Math.pow(1 - t, 3);
  window.bwGrafico = { colunas: (...a) => colunas(...a), brl, fmt, dica: (...a) => mostraDica(...a), escondeDica: () => escondeDica() };

  let dados = null, dias = 30, senha = '';
  const senhaSalva = () => { try { return sessionStorage.getItem('bw-painel') || ''; } catch { return ''; } };
  const guarda = s => { try { s ? sessionStorage.setItem('bw-painel', s) : sessionStorage.removeItem('bw-painel'); } catch {} };

  /* ---------- dica (tooltip) ---------- */
  const dica = $('#dica');
  const mostraDica = (x, y, titulo, linhas) => {
    dica.replaceChildren(el('p', '', titulo), ...linhas.map(([a, b]) => { const d = el('div'); d.append(el('span', '', a), el('b', '', b)); return d; }));
    dica.hidden = false;
    const r = dica.getBoundingClientRect();
    let l = x + 14, t = y - r.height - 12;
    if (l + r.width > innerWidth - 8) l = x - r.width - 14;
    if (t < 8) t = y + 16;
    dica.style.left = l + 'px'; dica.style.top = t + 'px';
  };
  const escondeDica = () => { dica.hidden = true; };

  /* ---------- números que contam ---------- */
  const conta = (alvo, valor, moeda) => {
    const final = moeda ? brl(valor) : fmt(valor);
    if (reduz || !valor) { alvo.textContent = final; return; }
    const de = +(alvo.dataset.atual || 0), t0 = performance.now();
    const f = t => {
      const p = Math.min(1, (t - t0) / 1000), v = de + (valor - de) * ease(p);
      alvo.textContent = moeda ? brl(v) : fmt(v);
      if (p < 1) requestAnimationFrame(f); else alvo.dataset.atual = valor;
    };
    requestAnimationFrame(f);
  };

  /* ---------- caminho suave entre pontos ----------
     As alças da curva ficam presas entre os dois pontos de cada trecho: a linha nunca inventa pico nem vale */
  const suave = P => {
    if (P.length < 2) return '';
    const g = i => P[Math.max(0, Math.min(P.length - 1, i))];
    const prende = (v, a, b) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
    let d = `M${P[0][0]},${P[0][1]}`;
    for (let i = 0; i < P.length - 1; i++) {
      const [p0, p1, p2, p3] = [g(i - 1), g(i), g(i + 1), g(i + 2)], k = 0.18;
      const y1 = prende(p1[1] + (p2[1] - p0[1]) * k, p1[1], p2[1]), y2 = prende(p2[1] - (p3[1] - p1[1]) * k, p1[1], p2[1]);
      d += `C${p1[0] + (p2[0] - p0[0]) * k},${y1} ${p2[0] - (p3[0] - p1[0]) * k},${y2} ${p2[0]},${p2[1]}`;
    }
    return d;
  };

  // dias do período, para o gráfico não pular dias sem visita
  const listaDias = (serie, campo) => {
    const mapa = new Map(serie.map(x => [x.dia, x[campo]]));
    const hoje = new Date(new Date().toLocaleString('en-US', fuso));
    const primeiro = dias ? new Date(hoje.getTime() - (dias - 1) * 864e5) : (serie[0] ? new Date(serie[0].dia + 'T12:00:00') : hoje);
    const out = [];
    for (let d = new Date(primeiro); d <= hoje; d = new Date(d.getTime() + 864e5)) {
      const k = d.toLocaleDateString('en-CA');
      out.push({ k, rotulo: d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', ''), v: mapa.get(k) || 0 });
    }
    return out.length > 1 ? out : [{ k: 'x', rotulo: '', v: 0 }, ...out];
  };

  /* ---------- gráfico de linha (visitantes por dia) ---------- */
  function linha(caixa, pontos, nome) {
    caixa.replaceChildren();
    const W = caixa.clientWidth, H = caixa.clientHeight;
    if (!W) return;
    if (!pontos.some(p => p.v)) caixa.append(el('p', 'ad-sem', 'Ainda sem dados nesse período.'));
    const max = Math.max(1, ...pontos.map(p => p.v)), topo = 26, base = 22;
    const X = i => 16 + (i / (pontos.length - 1)) * (W - 52), Y = v => topo + (1 - v / max) * (H - topo - base);
    const P = pontos.map((p, i) => [X(i), Y(p.v)]);
    const s = svg('svg', { width: W, height: H, role: 'img' });
    const id = 'g' + Math.random().toString(36).slice(2, 7);
    s.innerHTML = `<defs><linearGradient id="${id}l" x1="0" x2="1"><stop offset="0" stop-color="#8C4A5E"/><stop offset=".55" stop-color="#E0505A"/><stop offset="1" stop-color="#CF9996"/></linearGradient>
      <linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#CF9996" stop-opacity=".22"/><stop offset="1" stop-color="#CF9996" stop-opacity="0"/></linearGradient></defs>`;
    [...new Set([0, Math.round(max / 2), max])].forEach(v => {
      const y = Y(v);
      s.append(svg('line', { x1: 0, x2: W, y1: y, y2: y, stroke: '#EADFCF' }));
      const t = svg('text', { x: W - 8, y: y - 5, 'text-anchor': 'end', 'font-size': 10, fill: '#8A6E72' }); t.textContent = fmt(v); s.append(t);
    });
    const d = suave(P), ult = P[P.length - 1];
    s.append(svg('path', { d: `${d}L${ult[0]},${H}L${P[0][0]},${H}Z`, fill: `url(#${id}a)` }));
    const traco = svg('path', { d, fill: 'none', stroke: `url(#${id}l)`, 'stroke-width': 2.6, 'stroke-linecap': 'round', pathLength: 1 });
    traco.style.strokeDasharray = 1; traco.style.strokeDashoffset = reduz ? 0 : 1;
    s.append(traco);
    s.append(svg('circle', { cx: ult[0], cy: ult[1], r: 4.5, fill: '#CF9996', stroke: '#FFFFFF', 'stroke-width': 2 }));
    const guia = svg('line', { y1: 0, y2: H, stroke: '#8A6E72', 'stroke-opacity': .4, visibility: 'hidden' });
    const ponto = svg('circle', { r: 4.5, fill: '#CF9996', stroke: '#FFFFFF', 'stroke-width': 2, visibility: 'hidden' });
    s.append(guia, ponto);
    const area = svg('rect', { width: W, height: H, fill: 'transparent' });
    area.addEventListener('pointermove', e => {
      const r = s.getBoundingClientRect();
      const i = Math.max(0, Math.min(P.length - 1, Math.round(((e.clientX - r.left - 16) / (W - 52)) * (P.length - 1))));
      guia.setAttribute('x1', P[i][0]); guia.setAttribute('x2', P[i][0]); guia.setAttribute('visibility', 'visible');
      ponto.setAttribute('cx', P[i][0]); ponto.setAttribute('cy', P[i][1]); ponto.setAttribute('visibility', 'visible');
      mostraDica(r.left + P[i][0], r.top + P[i][1], pontos[i].rotulo, [[nome, fmt(pontos[i].v)]]);
    });
    area.addEventListener('pointerleave', () => { guia.setAttribute('visibility', 'hidden'); ponto.setAttribute('visibility', 'hidden'); escondeDica(); });
    s.append(area);
    caixa.append(s);
    requestAnimationFrame(() => requestAnimationFrame(() => { traco.style.transition = 'stroke-dashoffset 1.4s cubic-bezier(.3,.8,.2,1)'; traco.style.strokeDashoffset = 0; }));
  }

  /* ---------- colunas (cliques no WhatsApp por dia, receita por mês) ---------- */
  function colunas(caixa, pontos, nome = 'Cliques', vazio = 'Nenhum clique no WhatsApp nesse período ainda.', moeda = false) {
    caixa.replaceChildren();
    const W = caixa.clientWidth, H = caixa.clientHeight;
    if (!W) return;
    if (!pontos.some(p => p.v)) caixa.append(el('p', 'ad-sem', vazio));
    const max = Math.max(1, ...pontos.map(p => p.v)), n = pontos.length, gap = n > 40 ? 2 : 4;
    const larg = (W - 24 - gap * (n - 1)) / n;
    const s = svg('svg', { width: W, height: H });
    s.innerHTML = '<defs><linearGradient id="pcol" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#DDB0AD"/><stop offset="1" stop-color="#E0505A"/></linearGradient></defs>';
    pontos.forEach((p, i) => {
      const h = p.v ? Math.max(4, (p.v / max) * (H - 36)) : 2, x = 12 + i * (larg + gap), y = H - 14 - h;
      const r = svg('rect', { x, y: H - 14, width: Math.max(1, larg), height: 0, rx: Math.min(6, larg / 2), fill: p.v ? 'url(#pcol)' : '#EFE5D6' });
      r.style.transition = `y .9s cubic-bezier(.2,.9,.25,1) ${i * 12}ms, height .9s cubic-bezier(.2,.9,.25,1) ${i * 12}ms`;
      r.addEventListener('pointermove', e => mostraDica(e.clientX, e.clientY, p.rotulo, [[nome, moeda ? brl(p.v) : fmt(p.v)]]));
      r.addEventListener('pointerleave', escondeDica);
      s.append(r);
      requestAnimationFrame(() => requestAnimationFrame(() => { r.setAttribute('y', y); r.setAttribute('height', h); }));
    });
    caixa.append(s);
  }

  /* ---------- ondas: sessões por hora, computador em cima e celular embaixo ---------- */
  function ondas(caixa, porHora) {
    caixa.replaceChildren();
    const W = caixa.clientWidth, H = caixa.clientHeight;
    if (!W) return;
    const d = Array(24).fill(0), c = Array(24).fill(0);
    porHora.forEach(h => { d[h.hora] = h.desktop; c[h.hora] = h.celular; });
    if (!d.some(Boolean) && !c.some(Boolean)) caixa.append(el('p', 'ad-sem', 'Ainda sem sessões nesse período.'));
    const max = Math.max(1, ...d, ...c), meio = H / 2, amp = H / 2 - 16, X = i => 18 + (i / 23) * (W - 36);
    const s = svg('svg', { width: W, height: H });
    s.innerHTML = `<defs><linearGradient id="ond" x1="0" x2="1"><stop offset=".1" stop-color="#8C4A5E"/><stop offset=".9" stop-color="#B5637A"/></linearGradient>
      <linearGradient id="onc" x1="0" x2="1"><stop offset=".1" stop-color="#E0505A"/><stop offset=".9" stop-color="#CF9996"/></linearGradient></defs>`;
    s.append(svg('line', { x1: 18, x2: W - 18, y1: meio, y2: meio, stroke: '#EADFCF' }));
    [0, 6, 12, 18, 23].forEach(h => { const t = svg('text', { x: X(h), y: H - 4, 'text-anchor': 'middle', 'font-size': 10, fill: '#8A6E72' }); t.textContent = `${h}h`; s.append(t); });
    const pd = svg('path', { fill: 'none', stroke: 'url(#ond)', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
    const pc = svg('path', { fill: 'none', stroke: 'url(#onc)', 'stroke-width': 2.6, 'stroke-linecap': 'round' });
    s.append(pd, pc);
    const desenha = k => {
      pd.setAttribute('d', suave(d.map((v, i) => [X(i), meio - (3 + (v / max) * amp * k)])));
      pc.setAttribute('d', suave(c.map((v, i) => [X(i), meio + (3 + (v / max) * amp * k)])));
    };
    if (reduz) desenha(1);
    else { const t0 = performance.now(); const f = t => { const p = Math.min(1, (t - t0) / 1300); desenha(ease(p)); if (p < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
    const guia = svg('line', { y1: 6, y2: H - 16, stroke: '#8A6E72', 'stroke-opacity': .4, visibility: 'hidden' });
    s.append(guia);
    const area = svg('rect', { width: W, height: H, fill: 'transparent' });
    area.addEventListener('pointermove', e => {
      const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(23, Math.round(((e.clientX - r.left - 18) / (W - 36)) * 23)));
      guia.setAttribute('x1', X(i)); guia.setAttribute('x2', X(i)); guia.setAttribute('visibility', 'visible');
      mostraDica(r.left + X(i), r.top + 14, `${String(i).padStart(2, '0')}:00`, [['Computador', fmt(d[i])], ['Celular', fmt(c[i])]]);
    });
    area.addEventListener('pointerleave', () => { guia.setAttribute('visibility', 'hidden'); escondeDica(); });
    s.append(area);
    caixa.append(s);
  }

  /* ---------- rosca de aparelhos ---------- */
  const NOME_APARELHO = { desktop: 'Computador', celular: 'Celular', tablet: 'Tablet', outro: 'Outro' };
  const CORES = ['#CF9996', '#8C4A5E', '#E0505A', '#B5637A', '#3D0E18', '#D9C2B0'];
  function rosca(caixa, itens) {
    caixa.replaceChildren();
    const total = itens.reduce((a, b) => a + b.n, 0);
    const s = svg('svg', { viewBox: '0 0 120 120' });
    s.append(svg('circle', { cx: 60, cy: 60, r: 46, fill: 'none', stroke: '#EADFCF', 'stroke-width': 16 }));
    let ac = 0;
    const C = 2 * Math.PI * 46;
    itens.forEach((it, i) => {
      const parte = total ? it.n / total : 0;
      const arco = svg('circle', { cx: 60, cy: 60, r: 46, fill: 'none', stroke: CORES[i % CORES.length], 'stroke-width': 16,
        'stroke-dasharray': `0 ${C}`, 'stroke-dashoffset': -ac * C, transform: 'rotate(-90 60 60)', 'stroke-linecap': 'butt' });
      arco.style.transition = 'stroke-dasharray 1.1s cubic-bezier(.2,.9,.25,1)';
      s.append(arco);
      requestAnimationFrame(() => requestAnimationFrame(() => arco.setAttribute('stroke-dasharray', `${Math.max(0, parte * C - 1.5)} ${C}`)));
      ac += parte;
    });
    const t = svg('text', { x: 60, y: 58, 'text-anchor': 'middle', 'font-size': 20, 'font-weight': 600, fill: '#3D0E18', 'font-family': 'Bodoni Moda' }); t.textContent = fmt(total);
    const t2 = svg('text', { x: 60, y: 74, 'text-anchor': 'middle', 'font-size': 9, fill: '#8A6E72' }); t2.textContent = 'sessões';
    s.append(t, t2);
    const ul = el('ul');
    if (!itens.length) ul.append(el('li', '', 'Ainda sem sessões.'));
    itens.forEach((it, i) => {
      const li = el('li'); const cor = el('i'); cor.style.background = CORES[i % CORES.length];
      li.append(cor, el('span', '', NOME_APARELHO[it.nome] || it.nome), el('b', '', total ? `${Math.round((it.n / total) * 100)}%` : '0%'));
      ul.append(li);
    });
    caixa.append(s, ul);
  }

  /* ---------- barras ---------- */
  function barras(caixa, itens, vazio = 'Ainda sem dados.') {
    caixa.replaceChildren();
    if (!itens.length) { caixa.append(el('p', 'ad-nota', vazio)); return; }
    const max = Math.max(1, ...itens.map(x => x.n));
    itens.forEach(x => {
      const l = el('div', 'ad-barra'); const nome = el('span', '', x.nome); nome.title = x.nome;
      const f = el('span'); const i = el('i'); f.append(i);
      l.append(nome, f, el('b', '', fmt(x.n)));
      caixa.append(l);
      requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = (x.n / max) * 100 + '%'; }));
    });
  }

  /* ---------- trajeto ---------- */
  const NOME_PAGINA = { '/': 'Home' };
  const NOME_SECAO = { hero: 'Abertura', sobre: 'Sobre', gestao: 'Gestão de redes', producao: 'Produção de conteúdo', servicos: 'Outros serviços', cases: 'Cases', contato: 'Contato', avulso: 'Serviço avulso', rodape: 'Rodapé' };
  const ORDEM_SECAO = ['hero', 'sobre', 'gestao', 'producao', 'servicos', 'cases', 'contato', 'avulso', 'rodape'];

  function funil(f) {
    const passos = [['Entraram na home', f.home], ['Viram os serviços', f.servicos], ['Chegaram no contato', f.contato], ['Pediram contato (WhatsApp ou formulário)', f.pediu ?? f.whatsapp]];
    const base = Math.max(1, ...passos.map(p => p[1]));
    $('#g-funil').replaceChildren(...passos.map(([nome, n]) => {
      const li = el('li'); const lin = el('div', 'linha'); const b = el('b', '', fmt(n)); b.append(el('small', '', `${Math.round((n / base) * 100)}%`));
      lin.append(el('span', '', nome), b);
      const tr = el('div', 'trilho'); const i = el('i'); tr.append(i);
      li.append(lin, tr);
      requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = (n / base) * 100 + '%'; }));
      return li;
    }));
  }

  function secoes(t) {
    const mapa = new Map(t.secoes.map(s => [s.secao, s]));
    const lista = ORDEM_SECAO.map(id => ({ id, ...(mapa.get(id) || { viram: 0, ms: 0 }) }));
    const maxMs = Math.max(1, ...lista.map(s => s.ms));
    $('#g-secoes').replaceChildren(...lista.map(s => {
      const pct = t.homePv ? Math.round((s.viram / t.homePv) * 100) : 0;
      const li = el('li'); const lin = el('div', 'linha'); const b = el('b', '', tempo(s.ms)); b.append(el('small', '', `${pct}% viram`));
      lin.append(el('span', '', NOME_SECAO[s.id] || s.id), b);
      const tr = el('div', 'trilho'); const i = el('i'); tr.append(i);
      li.append(lin, tr);
      requestAnimationFrame(() => requestAnimationFrame(() => { i.style.width = (s.ms / maxMs) * 100 + '%'; }));
      return li;
    }));
  }

  /* ---------- mapa de calor: a home de verdade dentro de um iPhone e de um MacBook, com o calor por cima ---------- */
  let modoCalor = 'cliques';

  // paleta do calor: do violeta ao laranja quase amarelo, com transparência no frio
  const PALETA = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 1;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 256, 0);
    [[0, 'rgba(140,74,94,0)'], [.15, 'rgba(140,74,94,.6)'], [.4, '#B5637A'], [.6, '#E0505A'], [.8, '#CF9996'], [1, '#FFD166']].forEach(([o, cor]) => gr.addColorStop(o, cor));
    g.fillStyle = gr; g.fillRect(0, 0, 256, 1);
    return g.getImageData(0, 0, 256, 1).data;
  })();
  const corDaPaleta = (k, alfa) => { const i = Math.min(255, Math.max(0, Math.round(k * 255))) * 4; return `rgba(${PALETA[i]},${PALETA[i + 1]},${PALETA[i + 2]},${alfa})`; };
  const secaoNoSite = (doc, s) => s === 'rodape' ? doc.querySelector('body > footer, main ~ footer') : doc.getElementById(s);

  // cada aparelho é uma tela: o iframe da home na largura certa, escalado para caber, e um canvas com o calor
  function criaTela(moldura) {
    const v = moldura.dataset.v, largura = v === 'm' ? 390 : 1280;
    const palco = $('.ad-calor-palco', moldura), site = $('iframe', moldura), tela = $('canvas', moldura);
    const info = $(`[data-info="${v}"]`);
    const t = { v, pronto: false, altura: 0, escala: 1 };

    t.carrega = () => {
      t.pronto = false;
      site.style.width = largura + 'px';
      site.style.height = '900px';
      info.textContent = 'Carregando a home…';
      moldura.classList.add('carregando');
      site.src = `/?sem-rastreio=1&calor=${v}`;
    };
    // congela a home dentro da tela: sem vídeo, som, animações ou loops de JS gastando o aparelho de quem vê o painel
    const congela = (doc, win) => {
      doc.querySelectorAll('video,audio').forEach(m => { try { m.pause(); m.removeAttribute('autoplay'); m.preload = 'none'; } catch {} });
      try { win.requestAnimationFrame = () => 0; } catch {}
      try { const ultimo = win.setTimeout(() => {}, 0); for (let i = 0; i <= ultimo; i++) { win.clearTimeout(i); win.clearInterval(i); } } catch {}
    };
    let medido = false;
    const mede = () => {
      if (medido) return; medido = true;
      const doc = site.contentDocument;
      if (!doc) return;
      congela(doc, site.contentWindow);
      t.altura = Math.min(doc.documentElement.scrollHeight, 12000);
      site.style.height = t.altura + 'px';
      t.pronto = true;
      moldura.classList.remove('carregando');
      t.ajusta();
      t.desenha();
    };
    site.addEventListener('load', () => {
      const doc = site.contentDocument;
      if (!doc || !site.src) return;
      // altura fixa no herói (100svh viraria a página inteira), tudo visível e sem animações
      const st = doc.createElement('style');
      // sem a abertura (#intro), com tudo que entra ao rolar já visível e o herói com altura fixa (100vh viraria a página inteira)
      st.textContent = `#intro{display:none!important}#hero{min-height:${v === 'm' ? 760 : 820}px!important;height:auto!important}
        .rv{opacity:1!important;transform:none!important;transition:none!important}.clip>span{transform:none!important;transition:none!important}
        html{scroll-behavior:auto!important}*,*::before,*::after{animation:none!important;transition:none!important}
        body{overflow:visible!important}`;
      doc.head.append(st);
      // mede quando as fontes chegarem (ou em 1,5 s, o que vier primeiro)
      Promise.race([doc.fonts?.ready, new Promise(ok => setTimeout(ok, 1500))]).then(() => setTimeout(mede, 150));
    });
    // rede lenta: se a home não terminar de carregar em 10 s, mostra o que já tem
    t.carrega = (orig => () => { medido = false; orig(); setTimeout(() => { if (site.contentDocument?.body) mede(); }, 10000); })(t.carrega);
    t.ajusta = () => {
      if (!t.pronto) return;
      t.escala = moldura.clientWidth / largura;
      palco.style.width = largura * t.escala + 'px';
      palco.style.height = t.altura * t.escala + 'px';
      site.style.transform = `scale(${t.escala})`;
      tela.style.width = largura * t.escala + 'px';
      tela.style.height = t.altura * t.escala + 'px';
    };
    t.desenha = () => {
      if (!t.pronto || !dados) return;
      const doc = site.contentDocument, W = largura, H = t.altura;
      // o calor é desenhado no tamanho que aparece na tela (não na página inteira em tamanho real)
      const k = Math.min(t.escala * Math.min(devicePixelRatio || 1, 2), 1);
      tela.width = Math.max(1, Math.round(W * k)); tela.height = Math.max(1, Math.round(H * k));
      const ctx = tela.getContext('2d');
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const nome = v === 'm' ? 'celular' : 'computador';

      if (modoCalor === 'cliques') {
        const cliques = dados.cliques.filter(c => c.v === v);
        info.textContent = cliques.length ? `${fmt(cliques.length)} cliques` : `Sem cliques no ${nome} ainda`;
        if (!cliques.length) return;
        const sombra = document.createElement('canvas'); sombra.width = tela.width; sombra.height = tela.height;
        const sc = sombra.getContext('2d'), raio = v === 'm' ? 38 : 56;
        sc.setTransform(k, 0, 0, k, 0, 0);
        cliques.forEach(c => {
          const sec = secaoNoSite(doc, c.s); if (!sec) return;
          const r = sec.getBoundingClientRect();
          const x = r.left + c.x * r.width, y = r.top + c.y * r.height;
          const g = sc.createRadialGradient(x, y, 0, x, y, raio);
          g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(.5, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          sc.fillStyle = g; sc.fillRect(x - raio, y - raio, raio * 2, raio * 2);
        });
        const img = sc.getImageData(0, 0, tela.width, tela.height), px = img.data;
        for (let i = 0; i < px.length; i += 4) {
          const a = px[i + 3]; if (!a) continue;
          const k = Math.min(255, Math.round(a * 2)) * 4;
          px[i] = PALETA[k]; px[i + 1] = PALETA[k + 1]; px[i + 2] = PALETA[k + 2]; px[i + 3] = Math.min(245, PALETA[k + 3] + 70);
        }
        ctx.putImageData(img, 0, 0);
      } else {
        // atenção: cada seção ganha mais calor quanto mais tempo as pessoas passam nela (mesma paleta dos cliques)
        const tr = dados.trajeto, mapa = new Map(tr.secoes.map(s => [s.secao, s]));
        const totais = ORDEM_SECAO.map(id => { const s = mapa.get(id); return { id, ms: s ? s.ms : 0, viram: s ? s.viram : 0, total: s ? s.ms * s.viram : 0 }; });
        const max = Math.max(1, ...totais.map(s => s.total));
        info.textContent = tr.homePv ? `${fmt(tr.homePv)} visitas na home` : 'Sem visitas na home ainda';
        const fonte = Math.round(15 / (t.escala || 1));
        totais.forEach(s => {
          const sec = secaoNoSite(doc, s.id); if (!sec) return;
          const r = sec.getBoundingClientRect(), k = s.total / max;
          const g = ctx.createLinearGradient(0, r.top, 0, r.bottom);
          g.addColorStop(0, corDaPaleta(.2 + k * .8, .25 + k * .4)); g.addColorStop(1, corDaPaleta(.15 + k * .7, .12 + k * .25));
          ctx.fillStyle = g; ctx.fillRect(r.left, r.top, r.width, r.height);
          const pct = tr.homePv ? Math.round((s.viram / tr.homePv) * 100) : 0;
          const texto = `${NOME_SECAO[s.id]} · ${pct}% viram · ${tempo(s.ms)}`;
          ctx.font = `600 ${fonte}px Josefin Sans, sans-serif`;
          const larg = ctx.measureText(texto).width + fonte * 1.2;
          ctx.fillStyle = 'rgba(22,11,14,.88)';
          ctx.beginPath(); ctx.roundRect(r.left + fonte, r.top + fonte, larg, fonte * 2, fonte); ctx.fill();
          ctx.fillStyle = '#F5EFDC'; ctx.fillText(texto, r.left + fonte * 1.6, r.top + fonte * 2.35);
        });
      }
    };
    return t;
  }
  const telas = $$('.ad-calor-tela').map(criaTela);
  let telasCarregadas = false;
  const desenhaCalor = () => telas.forEach(t => t.desenha());
  const ajustaPalco = () => telas.forEach(t => t.ajusta());
  const carregaTelas = () => { if (!telasCarregadas) { telasCarregadas = true; telas.forEach(t => t.carrega()); } };

  const seg = (grupo, chave, aoMudar) => grupo.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    grupo.querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', x === b));
    aoMudar(b.dataset[chave]);
  });
  seg($('#calor-modo'), 'modo', m => { modoCalor = m; desenhaCalor(); });

  // opacidade do mapa: abaixa o calor e clareia a home por baixo, para ver em que botão as pessoas clicaram
  const opacidade = $('#calor-opacidade');
  const aplicaOpacidade = () => {
    const k = +opacidade.value / 100;
    $('#calor-opacidade-valor').textContent = `${opacidade.value}%`;
    $$('.ad-calor-palco').forEach(p => { p.style.setProperty('--calor', k); p.style.setProperty('--pelicula', (0.68 * k).toFixed(3)); });
    try { localStorage.setItem('bw-calor-opacidade', opacidade.value); } catch {}
  };
  try { const salvo = localStorage.getItem('bw-calor-opacidade'); if (salvo !== null) opacidade.value = salvo; } catch {}
  opacidade.addEventListener('input', aplicaOpacidade);
  aplicaOpacidade();

  // botões e links mais clicados, separados por celular e computador
  const maisClicados = () => ['m', 'd'].forEach(v => {
    const conta = {};
    dados.cliques.forEach(c => { if (c.v === v && c.a) conta[c.a] = (conta[c.a] || 0) + 1; });
    const itens = Object.entries(conta).map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n).slice(0, 8);
    barras($(`#g-clicados-${v}`), itens, 'Nenhum botão clicado ainda.');
  });

  /* ---------- abas (menu flutuante) ---------- */
  const ABAS = ['geral', 'clientes', 'contratos', 'financeiro', 'plano'];
  let aba = 'geral';
  function mostraAba(nova, rola = true) {
    aba = ABAS.includes(nova) ? nova : 'geral';
    $$('.ad-bloco').forEach(b => { b.hidden = b.dataset.aba !== aba; });
    $$('.ad-ilha a').forEach(a => { if (a.dataset.aba === aba) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (rola) scrollTo({ top: 0, behavior: reduz ? 'auto' : 'smooth' });
    if (aba === 'geral') carregaTelas();
    ABAS.forEach(a => document.body.classList.toggle('na-' + a, a === aba));
    document.dispatchEvent(new CustomEvent('ad-aba', { detail: aba })); // clientes, contratos e financeiro carregam quando a aba abre
    if (dados) requestAnimationFrame(desenha); // gráficos só têm tamanho quando a aba aparece
  }
  $('.ad-ilha').addEventListener('click', e => {
    const a = e.target.closest('a'); if (!a || !a.dataset.aba) return; // "Equipe" abre outra página
    e.preventDefault();
    history.replaceState(null, '', '#' + a.dataset.aba);
    mostraAba(a.dataset.aba);
  });

  // caixa de confirmação reaproveitada (excluir e disparar e-mails)
  async function pergunta({ titulo, texto, botao, perigo = true }) {
    const caixa = $('#confirma-excluir');
    $('#confirma-titulo').textContent = titulo;
    $('#confirma-texto').textContent = texto;
    $('#confirma-sim').textContent = botao;
    $('#confirma-sim').classList.toggle('ad-perigo', perigo);
    $('.ad-confirma-icone').hidden = !perigo;
    caixa.returnValue = '';
    caixa.showModal();
    return (await new Promise(ok => caixa.addEventListener('close', () => ok(caixa.returnValue), { once: true }))) === 'sim';
  }


  /* ---------- monta tudo ---------- */
  function desenha() {
    // os blocos aparecem primeiro: se algum gráfico falhar, o painel nunca fica preto
    $$('.ad-card:not(.entrou)').forEach((c, i) => setTimeout(() => c.classList.add('entrou'), reduz ? 0 : i * 45));
    try { monta(); } catch (err) { console.error(err); }
  }
  function monta() {
    const d = dados, r = d.resultados, v = d.visitas;
    const valores = { ...r, visitantes: v.visitantes, pv: v.pv, sessoes: v.sessoes };
    $$('[data-conta]').forEach(e => conta(e, valores[e.dataset.conta] || 0, e.hasAttribute('data-moeda')));
    $('#agora').textContent = r.agora;
    $('#conversao').textContent = (r.conversao * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    const negociando = r.negociando ? `${fmt(r.negociando)} em negociação` : 'ninguém em negociação agora';
    $('#res-ativos').replaceChildren(r.fechados_mes ? el('span', 'ad-sobe', `↑ ${fmt(r.fechados_mes)} fechado${r.fechados_mes > 1 ? 's' : ''} este mês`) : document.createTextNode(negociando));
    if (r.fechados_mes) $('#res-ativos').append(` · ${negociando}`);
    $('#res-contratos').textContent = r.pendentes ? `${fmt(r.pendentes)} esperando assinatura` : 'nenhum esperando assinatura';
    $('#ig-total').textContent = fmt(d.trajeto.funil.instagram);

    $('#tempo-medio').textContent = tempo(v.tempo_medio_ms);
    $('#pps').textContent = v.paginas_por_sessao.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    $('#rejeicao').textContent = Math.round(v.rejeicao * 100) + '%';
    $('#rolagem').textContent = v.rolagem + '%';

    linha($('#g-dias'), listaDias(v.porDia, 'visitantes'), 'Visitantes');
    ondas($('#g-horas'), v.porHora);
    colunas($('#g-whats-dias'), listaDias(v.whatsDia, 'n'));
    rosca($('#g-aparelhos'), d.aparelhos.dispositivos);
    barras($('#g-sistemas'), d.aparelhos.sistemas);
    barras($('#g-navegadores'), d.aparelhos.navegadores);
    barras($('#g-origens'), d.origens);
    $('#g-paginas').replaceChildren(...(d.paginas.length ? d.paginas : [{ nome: '—', n: 0, ms: 0, rolagem: 0 }]).map(p => {
      const tr = el('tr');
      [NOME_PAGINA[p.nome] || p.nome, fmt(p.n), tempo(p.ms), p.rolagem + '%'].forEach(x => tr.append(el('td', '', x)));
      return tr;
    }));
    funil(d.trajeto.funil);
    secoes(d.trajeto);
    desenhaCalor();
    maisClicados();
  }

  async function carrega(s) {
    const bt = $('#atualizar'); bt.classList.add('girando');
    try {
      const r = await fetch(`/api/admin?dias=${dias}`, { headers: { Authorization: 'Bearer ' + encodeURIComponent(s) }, cache: 'no-store' });
      if (r.status === 401) throw new Error('Senha incorreta.');
      if (!r.ok) throw new Error('Não deu para carregar agora. Tenta de novo.');
      dados = await r.json();
      senha = s; guarda(s);
      const primeira = $('#painel').hidden;
      $('#entrar').hidden = true; $('#painel').hidden = false;
      if (primeira) { mostraAba(location.hash.slice(1), false); carregaDrive(); }
      else desenha();
    } finally { bt.classList.remove('girando'); }
  }

  // Drive da agência: botão no topo (o link fica salvo no banco, não no código)
  let driveUrl = null;
  const pedePlano = (metodo, corpo) => fetch('/api/plano?acao=drive', { method: metodo, cache: 'no-store', headers: { Authorization: 'Bearer ' + encodeURIComponent(senha), 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  async function carregaDrive() {
    try { const r = await pedePlano('GET'); if (r.ok) driveUrl = (await r.json()).url; } catch {}
    desenhaDrive();
  }
  function desenhaDrive() {
    const a = $('#drive-agencia');
    if (driveUrl) { a.href = driveUrl; a.target = '_blank'; a.textContent = 'Drive da agência ↗'; }
    else { a.href = '#'; a.removeAttribute('target'); a.textContent = '+ Drive da agência'; }
    $('#drive-muda').hidden = !driveUrl;
  }
  async function mudaDrive() {
    const u = prompt('Cole o link da pasta do Google Drive da agência (deixe vazio para tirar):', driveUrl || '');
    if (u === null) return;
    const r = await pedePlano('PUT', { url: u.trim() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return alert(j.erro || 'Não deu para salvar agora. Tenta de novo.');
    driveUrl = j.url; desenhaDrive();
  }
  $('#drive-agencia').addEventListener('click', ev => { if (!driveUrl) { ev.preventDefault(); mudaDrive(); } });
  $('#drive-muda').addEventListener('click', mudaDrive);

  $('#entrar').addEventListener('submit', async e => {
    e.preventDefault();
    $('#erro').textContent = '';
    const b = e.target.querySelector('button'); b.disabled = true;
    try { await carrega($('#senha').value.trim()); } catch (err) { $('#erro').textContent = err.message; }
    b.disabled = false;
  });
  $('.ad-periodo').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('.ad-periodo button').forEach(x => x.setAttribute('aria-selected', x === b));
    dias = +b.dataset.dias;
    carrega(senha).catch(() => {});
  });
  $('#atualizar').addEventListener('click', () => carrega(senha).catch(() => {}));
  $('#sair').addEventListener('click', () => { guarda(''); location.reload(); });
  let redesenho;
  addEventListener('resize', () => { clearTimeout(redesenho); redesenho = setTimeout(() => { if (dados) { ajustaPalco(); desenha(); } }, 200); });
  // o "no site agora" e os números se atualizam sozinhos a cada minuto
  setInterval(() => { if (senha && !document.hidden) carrega(senha).catch(() => {}); }, 60000);
  if (senhaSalva()) carrega(senhaSalva()).catch(() => guarda(''));
})();
