// Desenha o texto de um contrato como documento: "# Título" vira título de cláusula,
// linha em branco separa parágrafos e campo ainda vazio ([Nome do campo]) aparece marcado.
const escreve = (alvo, linha) => linha.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]{1,60}\]|\{\{[^{}\n]{1,60}\}\})/).forEach(parte => {
  if (/^\*\*.+\*\*$/.test(parte)) { const b = document.createElement('strong'); escreve(b, parte.slice(2, -2)); alvo.append(b); }
  else if (/^\[.+\]$/.test(parte)) { const m = document.createElement('mark'); m.textContent = parte; alvo.append(m); }
  else if (/^\{\{.+\}\}$/.test(parte)) { const m = document.createElement('mark'); m.className = 'ct-da-pessoa'; m.textContent = parte.slice(2, -2).split('=')[0].trim(); alvo.append(m); }
  else if (parte) alvo.append(parte);
});
window.bwDoc = texto => {
  const doc = document.createDocumentFragment();
  String(texto || '').replace(/\r/g, '').split(/\n{2,}/).forEach(bloco => {
    bloco = bloco.trim();
    if (!bloco) return;
    // "# Título" vira título de cláusula, mesmo quando o texto da cláusula vem logo na linha de baixo
    const titulo = bloco.match(/^#\s+(.+)/);
    if (titulo) {
      const h = document.createElement('h3');
      h.textContent = titulo[1];
      doc.append(h);
      bloco = bloco.slice(titulo[0].length).trim();
      if (!bloco) return;
    }
    const linhas = bloco.split('\n');
    // tabela: linhas que começam com "|"; a primeira é o cabeçalho, linhas de traços são ignoradas
    if (linhas.every(l => /^\s*\|/.test(l))) {
      const tab = document.createElement('table');
      linhas.filter(l => !/^\s*\|[\s:|-]+\|?\s*$/.test(l)).forEach((l, i) => {
        const tr = document.createElement('tr');
        l.trim().replace(/^\||\|$/g, '').split('|').forEach(c => { const td = document.createElement(i ? 'td' : 'th'); escreve(td, c.trim()); tr.append(td); });
        tab.append(tr);
      });
      return doc.append(tab);
    }
    if (linhas.every(l => /^\s*-\s+/.test(l))) {
      const ul = document.createElement('ul');
      linhas.forEach(l => { const li = document.createElement('li'); escreve(li, l.replace(/^\s*-\s+/, '')); ul.append(li); });
      return doc.append(ul);
    }
    const p = document.createElement('p');
    linhas.forEach((linha, i) => { if (i) p.append(document.createElement('br')); escreve(p, linha); });
    doc.append(p);
  });
  return doc;
};
