// Lê cronogramas: PDF (com texto ou escaneado), print (imagem) ou texto digitado, e devolve a lista de conteúdos:
// data, hora, formato, modelo, título, intenção, roteiro, legenda e gravação.
// 1) o formato da skill "cronograma mensal BW"; 2) a tabela dos cronogramas antigos ("1 Seg 19/10 Vídeo Título ...");
// 3) qualquer lista com datas ("12/01", "seg 12/01", "12 de janeiro", "dia 12"...). Sem data entendida: data a confirmar.
(() => {
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const FORMATOS = 'Reels?|Vídeo|Video|Carrossel|Estático|Estatico|Stories|Story|Live|Post';
  const doisDig = n => String(n).padStart(2, '0');

  // ano e mês de referência do documento ("Dezembro, 2026", "19/10/2026", senão hoje)
  function referencia(texto) {
    const m = texto.match(new RegExp(`(${MESES.join('|')}),?\\s+(20\\d{2})`, 'i'));
    if (m) return { ano: +m[2], mes: MESES.indexOf(m[1].toLowerCase()) + 1 };
    const c = texto.match(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?[ \t]*[–—-][ \t]*[a-zç]+\.?,?[ \t]+(20\d{2})/i);
    if (c) return { ano: +c[2], mes: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].indexOf(c[1].toLowerCase()) + 1 };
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
  const EM_LINHA = { legenda: 'legenda', 'gravação': 'gravacao', gravacao: 'gravacao' };
  // junta as linhas que o PDF quebrou no meio da frase, mas mantém itens (1 ·), "CTA:", "Abertura:" etc. em linhas próprias
  const novaLinha = (ant, l) => /^\d{1,2}\s*[·.)-]\s/.test(l) || /^[A-ZÀ-Ý][\wÀ-ÿ]*(?: [\wÀ-ÿ]+){0,2}\s*:\s/.test(l) || /^[A-ZÀ-Ý][\wÀ-ÿ ()]{0,40} · /.test(l)
    || (/[.!?:”")\]]$/.test(ant) && /^[A-ZÀ-Ý“"\[(]/.test(l));
  function juntaLinhas(a) {
    let t = '';
    for (const l of a || []) t += !t ? l : (novaLinha(t.slice(t.lastIndexOf('\n') + 1), l) ? '\n' : ' ') + l;
    return t.replace(/[ \t]+/g, ' ').trim() || null;
  }
  function secoes(linhas) {
    const r = {}; let atual = null;
    const poe = (sec, t) => { r[sec] = r[sec] || []; if (t) r[sec].push(t); };
    for (const l of linhas) {
      if (ROTULOS[l]) { atual = ROTULOS[l]; poe(atual); continue; }
      // carrossel: os slides (CAPA, SLIDE 2..., CTA) entram no roteiro
      const slides = l.match(/^CAPA(?:\s+SLIDE \d+)*(?:\s+CTA)?\b\s*(.*)$/);
      if (slides) { atual = 'roteiro'; poe('roteiro', slides[1]); continue; }
      if (/^(SLIDE \d+|CTA)$/.test(l)) { atual = 'roteiro'; poe('roteiro'); continue; }
      if (rodape(l)) continue;
      // "Legenda: ..." e "Gravação: ..." no meio do texto mudam de seção
      const pedacos = l.split(/(?:^|\s)(?=(?:Legenda|Grava[çc][ãa]o)\s*:)/);
      for (const pd of pedacos) {
        const m = pd.match(/^(Legenda|Grava[çc][ãa]o)\s*:\s*(.*)$/);
        if (m) { atual = EM_LINHA[m[1].toLowerCase()]; poe(atual, m[2].trim()); }
        else if (atual && pd.trim()) poe(atual, pd.trim());
      }
    }
    const junta = a => (a || []).join(' ').replace(/[ \t]+/g, ' ').trim() || null;
    return { formato: junta(r.formato), modelo: junta(r.modelo), intencao: junta(r.intencao), roteiro: juntaLinhas(r.roteiro), legenda: junta(r.legenda), gravacao: junta(r.gravacao) };
  }

  window.bwLeCronograma = textoBruto => {
    const texto = String(textoBruto || '').replace(/\r/g, '');
    const ref = referencia(texto);
    const linhas = texto.split('\n').map(limpaLinha).filter(Boolean);
    const itens = new Map(); // chave: data|título em minúsculas
    const chave = i => `${i.data}|${(i.titulo || '').toLowerCase()}`;
    const poe = i => { const k = chave(i), j = itens.get(k); itens.set(k, j ? { ...j, ...Object.fromEntries(Object.entries(i).filter(([, v]) => v)) } : i); };

    // 1) "Detalhamento": "04/12 — 5 erros com investidor" + "Reels · List reveal · 18h"
    const RE_DET = /^(\d{1,2})\/(\d{1,2})\s+[—–-]\s+(.+)$/;
    for (let k = 0; k < linhas.length; k++) {
      const m = linhas[k].match(RE_DET);
      if (!m) continue;
      // a linha "Formato · Modelo · 18h" vem logo depois (o título pode ter quebrado em mais uma linha)
      let titulo = m[3], partes = null;
      for (let j = k + 1; j <= k + 3 && j < linhas.length && !RE_DET.test(linhas[j]); j++) {
        const ps = linhas[j].split(/\s+·\s+/);
        if (ps.length >= 2 && ps.length <= 4 && ps.every(x => x.length < 40)) { partes = ps; break; }
        titulo += ' ' + linhas[j];
      }
      const hs = partes && partes.find(x => /^\d{1,2}h(\d{2})?$/.test(x)), outras = partes ? partes.filter(x => x !== hs) : [];
      const hm = hs && hs.match(/^(\d{1,2})h(\d{2})?$/);
      poe({ data: dataDe(+m[1], +m[2], ref), titulo, formato: outras[0] || null, modelo: outras[1] || null, hora: hm ? hora(hm[1], hm[2]) : null });
    }

    // 2) Roteiros: título / "Seg 28/12 · 18h" / FORMATO ... GRAVAÇÃO. O "Roteiro 01" pode vir no topo ou no rodapé da página.
    const ehData = k => (/\b\d{1,2}\/\d{1,2}\b.*·\s*\d{1,2}h/.test(linhas[k]) || /^\w+-?\w*,\s*\d{1,2}\/\d{1,2}/.test(linhas[k]))
      && linhas.slice(k + 1, k + 4).some(l => ROTULOS[l]);
    const ancoras = [];
    linhas.forEach((l, k) => { if (ehData(k)) ancoras.push(k); });
    const para = l => rodape(l) || ROTULOS[l] || /^(\d{1,2})\/(\d{1,2})\s+[—–-]\s/.test(l);
    const inicios = ancoras.map((k, n) => {
      let i = k; const lim = n ? ancoras[n - 1] + 1 : 0;
      while (i > lim && k - i < 3 && !para(linhas[i - 1])) i--;
      return i;
    });
    ancoras.forEach((k, n) => {
      let fimB = n + 1 < ancoras.length ? inicios[n + 1] : linhas.length;
      const corpo = linhas.slice(k + 1, fimB);
      const c = corpo.findIndex(l => CABECA.test(l)); // "Roteiro 01 ..." fecha a página
      const s = secoes(c >= 0 ? corpo.slice(0, c) : corpo);
      const d = linhas[k].match(/(\d{1,2})\/(\d{1,2})/), h = linhas[k].match(/·\s*(\d{1,2})h(\d{2})?/);
      const titulo = linhas.slice(inicios[n], k).join(' ').trim();
      const data = dataDe(+d[1], +d[2], ref);
      const cab = linhas[inicios[n] - 1] || '';
      // estático: não tem roteiro, o título longo do bloco é o texto da arte
      if (!s.roteiro && titulo && /^(Estático|Estatico|Post)\b/.test(cab)) s.roteiro = titulo;
      // o roteiro completa o item do detalhamento do mesmo dia; o título do roteiro é o completo
      const doDia = [...itens.values()].filter(i => i.data === data);
      if (doDia.length === 1) { const i = doDia[0]; itens.delete(chave(i)); poe({ ...i, ...Object.fromEntries(Object.entries(s).filter(([, v]) => v)), titulo: titulo || i.titulo, hora: i.hora || hora(h?.[1], h?.[2]) }); }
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


  // ——— leitura livre (print, texto digitado, PDF fora do padrão) ———
  const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const SEMANA = '(?:seg(?:unda)?|ter(?:ça|ca)?|qua(?:rta)?|qui(?:nta)?|sex(?:ta)?|s[áa]b(?:ado)?|dom(?:ingo)?)(?:[- ]feira)?\\.?';
  const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const mesDoNome = n => { const k = semAcento(n).slice(0, 3); const i = MESES_CURTOS.map(semAcento).indexOf(k); return i < 0 ? 0 : i + 1; };
  const valida = (a, m, d) => { const x = new Date(a, m - 1, d); return x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === d; };
  const anoDe = a => (a < 100 ? 2000 + a : a);
  const NOME_MES = '(jan(?:eiro)?|fev(?:ereiro)?|mar(?:[çc]o)?|abr(?:il)?|mai(?:o)?|jun(?:ho)?|jul(?:ho)?|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|nov(?:embro)?|dez(?:embro)?)\\.?';
  // cada regra: expressão, e como virar { ano?, mes, dia }
  const REGRAS_DATA = [
    [/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/, m => ({ ano: +m[1], mes: +m[2], dia: +m[3] })],
    [/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})\b/, m => ({ ano: anoDe(+m[3]), mes: +m[2], dia: +m[1] })],
    [new RegExp(`\\b(\\d{1,2})\\s*(?:de\\s+|\\/\\s*|-\\s*)?${NOME_MES}(?:\\s+(?:de\\s+)?(20\\d{2}))?(?![a-zà-ú])`, 'i'), m => ({ ano: m[3] ? +m[3] : null, mes: mesDoNome(m[2]), dia: +m[1] })],
    [/(?<![\d:])(\d{1,2})[\/.](\d{1,2})(?![\d:\/])/, m => ({ mes: +m[2], dia: +m[1] })],
    [/(?<![\d:])(\d{1,2})-(\d{1,2})(?![\d:\-])/, m => ({ mes: +m[2], dia: +m[1] })],
    [/\bdia\s+(\d{1,2})\b/i, (m, ref) => ({ mes: ref.mes, dia: +m[1] })],
  ];
  // acha a data numa linha; devolve { data: 'AAAA-MM-DD', resto } ou null
  function achaData(linha, ref) {
    for (const [re, conv] of REGRAS_DATA) {
      const m = linha.match(re); if (!m) continue;
      const d = conv(m, ref); if (!d.mes || !d.dia) continue;
      let data;
      if (d.ano) { if (!valida(d.ano, d.mes, d.dia)) continue; data = `${d.ano}-${doisDig(d.mes)}-${doisDig(d.dia)}`; }
      else { data = dataDe(d.dia, d.mes, ref); const [a, mm, dd] = data.split('-').map(Number); if (!valida(a, mm, dd)) continue; }
      return { data, resto: (linha.slice(0, m.index) + ' ' + linha.slice(m.index + m[0].length)) };
    }
    return null;
  }
  const RE_HORA = /(?:(?:^|\s)[àa]s\s+)?\b(\d{1,2})(?:h(\d{2})?\b|:(\d{2})\b)(?:\s*h(?:oras?)?\b)?/i;
  const FORMATO_NOME = [[/\breels?\b/i, 'Reels'], [/\bcarross[eé]l\b/i, 'Carrossel'], [/\best[áa]tico\b|\bpost\b/i, 'Estático'], [/\bstor(?:y|ies)\b/i, 'Stories'], [/\bv[íi]deo\b/i, 'Vídeo'], [/\blive\b/i, 'Live'], [/\btiktok\b/i, 'TikTok']];
  function detalhes(texto) {
    let t = ' ' + texto + ' ', hora = null, formato = null;
    const h = t.match(RE_HORA);
    if (h && +h[1] < 24) { hora = `${doisDig(h[1])}:${h[2] || h[3] || '00'}`; t = t.replace(h[0], ' '); }
    for (const [re, nome] of FORMATO_NOME) {
      const f = t.match(re); if (!f) continue;
      formato = nome;
      // tira a palavra do título só quando ela é um rótulo ("Reels - título", "Carrossel: título") ou está sozinha no fim
      const depois = t.slice(f.index + f[0].length);
      if (/^\s*[-–—:|·]/.test(depois) || !depois.trim() || /^[\s\-–—:|·,]*$/.test(t.slice(0, f.index)) && /^\s*$/.test(depois.replace(/[-–—:|·]/g, ''))) t = t.slice(0, f.index) + ' ' + depois;
      break;
    }
    t = t.replace(new RegExp(`^\\s*(?:${SEMANA})[\\s,.:-]*`, 'i'), ' ').replace(new RegExp(`[\\s,:-]+(?:${SEMANA})\\s*$`, 'i'), ' ')
      .replace(/^\s*\d{1,2}[.)]\s+/, ' ')
      .replace(/^[\s\-–—:|·•,*▪●>]+|[\s\-–—:|·•,*▪●]+$/g, '').replace(/\s{2,}/g, ' ').trim();
    return { hora, formato, titulo: t };
  }
  const ehCabecalho = l => /cronograma|calend[áa]rio|planejamento|conte[úu]do do m[êe]s/i.test(l) && l.length < 80
    || new RegExp(`^(${MESES.join('|')})(\\s+(de\\s+)?20\\d{2})?$`, 'i').test(l.trim());
  const MARCADOR = /^\s*(?:[-•*▪●>]|\d{1,2}[.)])\s+/;

  window.bwLeTextoLivre = textoBruto => {
    const texto = String(textoBruto || '').replace(/\r/g, '');
    const ref = referencia(texto);
    const itens = []; let atual = null;
    for (const bruta of texto.split('\n')) {
      const l = bruta.replace(/\s+/g, ' ').trim();
      if (!l || ehCabecalho(l)) continue;
      const d = achaData(l, ref);
      if (d) {
        const x = detalhes(d.resto);
        atual = { data: d.data, hora: x.hora, formato: x.formato, titulo: x.titulo || 'Sem título' };
        itens.push(atual); continue;
      }
      const x = detalhes(l);
      if (!x.titulo) continue;
      if (!atual || MARCADOR.test(l) || (x.formato && x.titulo.length < 90)) {
        atual = { data: null, hora: x.hora, formato: x.formato, titulo: x.titulo };
        itens.push(atual);
      } else atual.roteiro = (atual.roteiro ? atual.roteiro + '\n' : '') + l;
    }
    return itens;
  };
  // tenta o formato da BW primeiro; se não achar nada, lê como lista livre
  // uma linha solta (organizador de mensagens): data, hora, formato e o resto do texto
  window.bwDataNaLinha = (linha, textoTodo) => {
    const d = achaData(linha, referencia(String(textoTodo || linha)));
    const resto = (d ? d.resto : linha).replace(/\s{2,}/g, ' ').trim();
    return { data: d ? d.data : null, resto, ...detalhes(resto) };
  };
  window.bwLeQualquer = texto => { const a = window.bwLeCronograma(texto); return a.length ? a : window.bwLeTextoLivre(texto); };

  // ——— print (imagem): lê o texto com o Tesseract (carregado só quando precisa) ———
  const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let tesseract = null;
  function carregaTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return tesseract || (tesseract = new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = TESSERACT; s.async = true;
      s.onload = () => ok(window.Tesseract);
      s.onerror = () => { tesseract = null; falha(new Error('Não consegui carregar o leitor de imagem. Confira a internet e tente de novo.')); };
      document.head.appendChild(s);
    }));
  }
  window.bwTextoDaImagem = async (imagens, aoAndar) => {
    const T = await carregaTesseract();
    let worker;
    try {
      worker = await T.createWorker('por', 1, { logger: m => { if (aoAndar && m.status === 'recognizing text') aoAndar(m.progress); } });
    } catch { throw new Error('Não consegui preparar a leitura em português. Confira a internet e tente de novo.'); }
    try {
      let texto = '';
      for (const img of [].concat(imagens)) { const { data } = await worker.recognize(img); texto += data.text + '\n'; }
      return texto;
    } finally { worker.terminate(); }
  };

  // extrai o texto do PDF no navegador com o pdf.js (carregado só quando precisa)
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';
  window.bwTextoDoPdf = async (arquivo, aoAndar) => {
    let pdfjs, doc;
    try { pdfjs = await import(PDFJS); } catch { throw new Error('Não consegui carregar o leitor de PDF. Confira a internet e tente de novo.'); }
    pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
    try { doc = await pdfjs.getDocument({ data: await arquivo.arrayBuffer() }).promise; }
    catch (e) {
      if (e && e.name === 'PasswordException') throw new Error('Esse PDF tem senha. Exporte de novo sem senha e tente outra vez.');
      if (e && e.name === 'InvalidPDFException') throw new Error('Esse arquivo não é um PDF válido ou está corrompido. Exporte o PDF de novo.');
      throw new Error('Não consegui abrir esse PDF (' + (e && e.message || 'erro desconhecido') + ').');
    }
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
    // PDF escaneado (só imagem, sem texto): desenha as páginas e lê como print
    if (texto.replace(/\s/g, '').length < 20) {
      const telas = [];
      for (let p = 1; p <= Math.min(doc.numPages, 12); p++) {
        const pagina = await doc.getPage(p), vp = pagina.getViewport({ scale: 2 });
        const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
        await pagina.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
        telas.push(cv);
      }
      return window.bwTextoDaImagem(telas, aoAndar);
    }
    return texto;
  };
})();
