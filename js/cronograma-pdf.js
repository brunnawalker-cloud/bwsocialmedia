// Lê o texto do PDF de cronograma (o formato da skill "cronograma mensal BW") e devolve a lista de conteúdos:
// data, hora, formato, modelo, título, intenção, roteiro, legenda e gravação.
// Também entende a tabela dos cronogramas antigos ("1 Seg 19/10 Vídeo Título ...").
(() => {
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const FORMATOS = 'Reels?|Vídeo|Video|Carrossel|Estático|Estatico|Stories|Story|Live|Post';
  const doisDig = n => String(n).padStart(2, '0');

  // ano e mês de referência do documento ("Dezembro, 2026", "19/10/2026", senão hoje)
  function referencia(texto) {
    const m = texto.match(new RegExp(`(${MESES.join('|')}),?\\s+(20\\d{2})`, 'i'));
    if (m) return { ano: +m[2], mes: MESES.indexOf(m[1].toLowerCase()) + 1 };
    const d = texto.match(/\b\d{1,2}\/(\d{1,2})\/(20\d{2})\b/);
    if (d) return { ano: +d[2], mes: +d[1] };
    const h = new Date(); return { ano: h.getFullYear(), mes: h.getMonth() + 1 };
  }
  // "04/12" vira "2026-12-04"; janeiro num cronograma de dezembro vai para o ano seguinte
  function dataDe(dia, mes, ref) {
    let ano = ref.ano;
    if (mes - ref.mes < -6) ano++; else if (mes - ref.mes > 6) ano--;
    return `${ano}-${doisDig(mes)}-${doisDig(dia)}`;
  }
  const hora = (h, m) => (h ? `${doisDig(h)}:${m || '00'}` : null);
  const limpaLinha = l => l.replace(/\s+/g, ' ').trim();
  const CABECA = /^(Roteiro|Carrossel|Estático|Estatico|Story|Stories|Reels?|Vídeo|Post) \d+\b/;
  const rodape = l => /^Cronograma \+ Aprovação|^Brunna Walker\b.*\d{4}$/.test(l) || CABECA.test(l);

  // seções de um roteiro: tudo entre um rótulo em caixa alta e o próximo
  const ROTULOS = { FORMATO: 'formato', MODELO: 'modelo', 'INTENÇÃO': 'intencao', INTENCAO: 'intencao', ROTEIRO: 'roteiro', TEXTO: 'roteiro', LEGENDA: 'legenda', 'GRAVAÇÃO': 'gravacao', GRAVACAO: 'gravacao', DESIGN: 'gravacao', ARTE: 'gravacao' };
  function secoes(linhas) {
    const r = {}; let atual = null;
    for (const l of linhas) {
      if (ROTULOS[l]) { atual = ROTULOS[l]; r[atual] = r[atual] || []; continue; }
      // carrossel: os slides (CAPA, SLIDE 2..., CTA) entram no roteiro
      const slides = l.match(/^CAPA(?:\s+SLIDE \d+)*(?:\s+CTA)?\b\s*(.*)$/);
      if (slides) { atual = 'roteiro'; r.roteiro = r.roteiro || []; if (slides[1]) r.roteiro.push(slides[1]); continue; }
      if (/^(SLIDE \d+|CTA)$/.test(l)) { atual = 'roteiro'; r.roteiro = r.roteiro || []; continue; }
      if (rodape(l)) { atual = null; continue; }
      if (atual) r[atual].push(l);
    }
    const junta = a => (a || []).join(' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim() || null;
    return { formato: junta(r.formato), modelo: junta(r.modelo), intencao: junta(r.intencao), roteiro: junta(r.roteiro), legenda: junta(r.legenda), gravacao: junta(r.gravacao) };
  }

  window.bwLeCronograma = textoBruto => {
    const texto = String(textoBruto || '').replace(/\r/g, '');
    const ref = referencia(texto);
    const linhas = texto.split('\n').map(limpaLinha).filter(Boolean);
    const itens = new Map(); // chave: data|título em minúsculas
    const chave = i => `${i.data}|${(i.titulo || '').toLowerCase()}`;
    const poe = i => { const k = chave(i), j = itens.get(k); itens.set(k, j ? { ...j, ...Object.fromEntries(Object.entries(i).filter(([, v]) => v)) } : i); };

    // 1) "Detalhamento": "04/12 — 5 erros com investidor" + "Reels · List reveal · 18h"
    for (let k = 0; k < linhas.length; k++) {
      const m = linhas[k].match(/^(\d{1,2})\/(\d{1,2})\s+[—–-]\s+(.+)$/);
      if (!m) continue;
      const prox = linhas[k + 1] || '';
      const p = prox.match(/^([^·]+?)\s*·\s*([^·]+?)(?:\s*·\s*(\d{1,2})h(\d{2})?)?$/);
      poe({ data: dataDe(+m[1], +m[2], ref), titulo: m[3], formato: p ? p[1] : null, modelo: p ? p[2] : null, hora: p ? hora(p[3], p[4]) : null });
    }

    // 2) Roteiros: "Roteiro 01 ..." / título / "Quarta, 02/12 · 18h" / FORMATO ... GRAVAÇÃO
    const blocos = [];
    linhas.forEach((l, k) => { if (CABECA.test(l)) blocos.push(k); });
    blocos.forEach((ini, n) => {
      const fim = blocos[n + 1] ?? linhas.length;
      const bloco = linhas.slice(ini + 1, fim);
      const iData = bloco.findIndex(l => /\b(\d{1,2})\/(\d{1,2})\b.*·\s*\d{1,2}h/.test(l) || /^\w+-?\w*,\s*\d{1,2}\/\d{1,2}/.test(l));
      if (iData < 0) return;
      const d = bloco[iData].match(/(\d{1,2})\/(\d{1,2})/), h = bloco[iData].match(/·\s*(\d{1,2})h(\d{2})?/);
      const titulo = bloco.slice(0, iData).join(' ').trim();
      const data = dataDe(+d[1], +d[2], ref);
      const s = secoes(bloco.slice(iData + 1));
      // estático: não tem roteiro, o título longo do bloco é o texto da arte
      if (!s.roteiro && titulo && /^(Estático|Estatico|Post)\b/.test(linhas[ini])) s.roteiro = titulo;
      // o roteiro completa o item do detalhamento do mesmo dia (o título do roteiro costuma ser mais longo)
      const doDia = [...itens.values()].filter(i => i.data === data);
      if (doDia.length === 1) { const i = doDia[0]; itens.delete(chave(i)); poe({ ...i, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v)), hora: i.hora || hora(h?.[1], h?.[2]) }); }
      else poe({ data, titulo: titulo || 'Roteiro sem título', hora: hora(h?.[1], h?.[2]), ...s });
    });

    // 3) Tabela dos cronogramas antigos: "1 Seg 19/10 Vídeo A história da Dra. Marli Editado, aguarda aprovação"
    if (!itens.size) {
      const re = new RegExp(`^\\d{1,2}\\s+\\S{3}\\s+(\\d{1,2})\\/(\\d{1,2})(?:\\s*\\([^)]*\\))?\\s+(${FORMATOS})\\s+(.+)$`, 'i');
      for (const l of linhas) {
        const m = l.match(re); if (!m) continue;
        poe({ data: dataDe(+m[1], +m[2], ref), formato: m[3], titulo: m[4].replace(/\s+(Editad[oa]|Gravad[oa]|Texto escrito|Roteiro escrito|N[ÃA]O GRAVADO|Aprovad[oa]|Postad[oa]|A gravar|A editar)\b.*$/i, '') });
      }
    }
    return [...itens.values()].sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')));
  };

  // extrai o texto do PDF no navegador com o pdf.js (carregado só quando precisa)
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';
  window.bwTextoDoPdf = async arquivo => {
    const pdfjs = await import(PDFJS);
    pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
    const doc = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise;
    let texto = '';
    for (let p = 1; p <= doc.numPages; p++) {
      const pagina = await doc.getPage(p);
      const { items } = await pagina.getTextContent();
      // junta por linha: o pdf.js marca o fim da linha (hasEOL); quando não marca, usa a altura do texto
      let y = null;
      for (const it of items) {
        const yi = it.transform ? Math.round(it.transform[5]) : y;
        if (y !== null && yi !== null && Math.abs(yi - y) > 2 && !texto.endsWith('\n')) texto += '\n';
        texto += it.str;
        if (it.hasEOL) texto += '\n';
        y = yi;
      }
      texto += '\n';
    }
    return texto;
  };
})();
