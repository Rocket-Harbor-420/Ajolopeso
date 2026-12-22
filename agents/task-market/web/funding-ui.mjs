import { baseUsdcUnits, fundingSteps, sources, circleSource } from '../funding-route-plan.mjs';
import { baseReader, readSaleQuote, deployment } from '../funding-route-quote.mjs';
import { formatUnits } from 'viem';

export function setupFundingPlanner(getLanguage) {
  const form = document.getElementById('funding-form'), source = document.getElementById('funding-source');
  const amount = document.getElementById('funding-amount'), result = document.getElementById('funding-result');
  const submit = document.getElementById('funding-submit');
  const tr = (es,en) => getLanguage() === 'es' ? es : en;
  for (const [key,network] of Object.entries(sources)) {
    const option = document.createElement('option'); option.value = key; option.textContent = network.name; source.append(option);
  }
  let last = null, generation = 0;
  function render() {
    result.replaceChildren();
    if (!last) return;
    if (last.error) { result.textContent = tr('No fue posible validar la cotización. Revisa el importe, la disponibilidad de venta y la conexión. No se movieron fondos.',
      'The quote could not be verified. Check the amount, sale availability and connection. No funds moved.'); return; }
    const summary = document.createElement('p');
    summary.textContent = `${tr('Cotización en Base','Base quote')}: ${formatUnits(BigInt(last.quote.ajopAtomic),18)} AJOP · ${tr('bloque finalizado','finalized block')} ${last.quote.block}`;
    const list = document.createElement('ol');
    for (const step of fundingSteps(last.source)) {
      const item = document.createElement('li'); item.textContent = step[getLanguage()]; list.append(item);
    }
    const link = document.createElement('a'); link.href = circleSource; link.textContent = tr('Redes admitidas por Circle','Circle supported networks');
    const buy = document.createElement('a'); buy.href = 'https://ajolopeso-proyecto.sunsetgull22.chatgpt.site/comprar-ajop-tareas.html';
    buy.textContent = tr('Abrir asistente de compra en Base','Open Base purchase assistant');
    result.append(summary,list,link,document.createElement('br'),buy);
  }
  form.addEventListener('input', () => { generation++; last = null; render(); });
  form.addEventListener('submit', async event => {
    event.preventDefault(); const current = ++generation; submit.disabled = true; last = null;
    result.textContent = tr('Consultando Base…','Checking Base…');
    try {
      const units = baseUsdcUnits(amount.value.trim()); fundingSteps(source.value);
      const quote = await readSaleQuote(baseReader(),units);
      if (current === generation) { last = {source:source.value,quote}; render(); }
    } catch { if (current === generation) { last = {error:true}; render(); } }
    finally { submit.disabled = false; }
  });
  return render;
}
