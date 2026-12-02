import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const endereco = process.argv[2] ?? 'http://localhost:3100';

async function medidas(pagina) {
  return pagina.evaluate(() => {
    const pista = document.querySelector('.reels__percurso');
    const palco = document.querySelector('.reels__palco');
    const carril = document.querySelector('.reels__carril');
    const lista = document.querySelector('.reels__fila');
    const topo = parseFloat(getComputedStyle(palco).top);
    return {
      inicio: pista.getBoundingClientRect().top + scrollY - topo,
      curso: pista.offsetHeight - palco.offsetHeight,
      excesso: lista.getBoundingClientRect().width - carril.clientWidth,
      x: new DOMMatrixReadOnly(getComputedStyle(lista).transform).m41,
      animacoes: lista.getAnimations().length,
      overflow: getComputedStyle(carril).overflowX,
    };
  });
}

async function avancar(pagina, fracao) {
  const m = await medidas(pagina);
  await pagina.evaluate(({ m, fracao }) => window.scrollTo({ top: m.inicio + m.curso * fracao, behavior: 'instant' }), { m, fracao });
  await pagina.waitForTimeout(150);
  const depois = await medidas(pagina);
  assert.ok(Math.abs(depois.x + depois.excesso * fracao) < 2, `posição ${fracao}: ${depois.x}, esperado ${-depois.excesso * fracao}`);
}

for (const [nome, motor] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await motor.launch();
  try {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      const pagina = await browser.newPage({ viewport, bypassCSP: true });
      // O contexto local ignora CSP sem substituir a resposta HTML do Next.
      // Intercetar essa resposta impedia a hidratação (0 animações e sem React).
      await pagina.goto(endereco);
      await pagina.waitForTimeout(5000);
      await pagina.waitForFunction(() => document.querySelectorAll('.reels__fila').length === 1);
      await avancar(pagina, 0.25);
      await pagina.evaluate(() => {
        window.bloquearScroll = e => e.stopImmediatePropagation();
        window.addEventListener('scroll', window.bloquearScroll, true);
      });
      for (const fracao of [0.5, 0.9, 0.1, 0, 1]) await avancar(pagina, fracao);
      await pagina.evaluate(() => window.removeEventListener('scroll', window.bloquearScroll, true));
      assert.equal((await medidas(pagina)).animacoes, 1);
      await pagina.setViewportSize({ width: viewport.width + 30, height: viewport.height - 60 });
      await pagina.waitForTimeout(200);
      await avancar(pagina, 0.5);
      await pagina.emulateMedia({ reducedMotion: 'reduce' });
      await pagina.waitForTimeout(100);
      assert.equal((await medidas(pagina)).animacoes, 0);
      assert.equal((await medidas(pagina)).overflow, 'auto');
      await pagina.emulateMedia({ reducedMotion: 'no-preference' });
      await pagina.waitForTimeout(100);
      await avancar(pagina, 0.5);
      // Focar um extremo com Tab tem de o trazer à área visível.
      await pagina.locator('.reels__carril').focus();
      // WebKit no macOS usa Option+Tab para incluir links na navegação.
      await pagina.keyboard.press(nome === 'webkit' ? 'Alt+Tab' : 'Tab');
      await pagina.waitForTimeout(200);
      assert.ok(await pagina.evaluate(() => {
        const ativo = document.activeElement;
        const r = ativo.getBoundingClientRect();
        return ativo.matches('.reels__fila a') && r.left >= -1 && r.right <= innerWidth + 1 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('a') === ativo;
      }), 'foco e área de toque visíveis');
      for (const link of await pagina.locator('.reels__fila a:visible').all()) {
        await link.focus();
        await pagina.waitForTimeout(100);
        const caixa = await link.boundingBox();
        assert.ok(caixa && caixa.x >= -2 && caixa.x + caixa.width <= (viewport.width + 30) + 2, 'todos os links acessíveis pelo foco');
      }
      console.log(`${nome} ${viewport.width}: nativa, inversão, extremos, resize, preferência e foco OK`);
      await pagina.close();
    }
    const alternativa = await browser.newPage({ viewport: { width: 390, height: 844 }, bypassCSP: true });
    await alternativa.addInitScript(() => { window.ViewTimeline = undefined; });
    await alternativa.goto(endereco);
    await alternativa.waitForTimeout(5000);
    for (const fracao of [0, 0.5, 1, 0.2]) await avancar(alternativa, fracao);
    assert.equal((await medidas(alternativa)).animacoes, 0);
    console.log(`${nome}: alternativa sem API OK`);
    await alternativa.close();
  } finally { await browser.close(); }
}
