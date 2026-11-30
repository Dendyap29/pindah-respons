// Chrome copies this function into the active tab, so its helpers live inside it.
export async function interact(action, request) {
  async function run() {
    const text = (value) => String(value ?? '').replace(/\s+/gu, ' ').trim();
    const destination = new URL(request.destination);
    const base = destination.pathname.replace(/\/viewform$/, '');
    const current = location.pathname.replace(/\/$/, '');
    const onForm = location.origin === destination.origin && current === `${base}/viewform`;
    const onResponse = location.origin === destination.origin && current === `${base}/formResponse`;
    const visible = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
    const form = document.querySelector('form#mG61Hd');
    const heading = document.querySelector('[role="heading"][aria-level="1"], h1');
    const title = text(heading?.innerText);

    if (action === 'state') {
      if (!onForm && !onResponse) return 'outside';
      const body = document.body.innerText;
      if (!form && onResponse && title === request.title && request.messages.some(message => text(body).includes(text(message)))) return 'accepted';
      if (form && (onForm || onResponse)) return 'form';
      return 'unknown';
    }

    if ((!onForm && !onResponse) || !form) {
      throw new Error('Buka tautan pengisian Google Form yang aktif di tab asal.');
    }
    const buttons = Array.from(form.querySelectorAll('button, [role="button"]')).filter(visible);
    const button = (pattern) => buttons.find(el => pattern.test(text(el.getAttribute('aria-label') || el.innerText)));
    const submit = button(/^(Kirim|Submit)$/i);
    if (!submit || button(/^(Berikutnya|Next)$/i)) {
      throw new Error('Gunakan formulir satu halaman dengan tombol Kirim atau Submit.');
    }
    const fields = Array.from(form.querySelectorAll('input, textarea, [role="radiogroup"]')).filter(visible);
    const questionHeading = Array.from(form.querySelectorAll('[role="heading"][aria-level="3"][id]')).filter(visible);
    const controls = questionHeading.map(label => {
      const titleText = text(label.textContent);
      const options = fields.filter(el => el.getAttribute('aria-labelledby')?.split(/\s+/).includes(label.id));
      const element = options.length === 1 ? options[0] : null;
      const required = element?.getAttribute('aria-required') === 'true' || element?.required === true || titleText.endsWith('*');
      const title = titleText.replace(/\s*\*$/, '');
      if (!element) throw new Error(`Jenis pertanyaan “${title}” belum didukung.`);
      if (element.getAttribute('role') === 'radiogroup') {
        const choices = Array.from(element.querySelectorAll('[role="radio"]')).filter(visible);
        const values = choices.map(choice => choice.getAttribute('aria-label') || choice.getAttribute('data-value') || text(choice.innerText));
        return { element, choices, question: { title, required, type: 'radio', options: values } };
      }
      if (element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement && ['text', 'number', 'email', 'tel', 'url'].includes(element.type))) {
        return { element, question: { title, required, type: 'text', options: [] } };
      }
      throw new Error(`Jenis pertanyaan “${title}” belum didukung.`);
    });
    const questions = controls.map(({ question }) => question);
    if (!title || !questions.length || buttons.length === 0) throw new Error('Pertanyaan Google Form belum terbaca.');
    if (action === 'probe') return { title, questions };
    if (title !== request.title || JSON.stringify(questions) !== JSON.stringify(request.questions)) {
      throw new Error('Pertanyaan atau pilihan formulir berubah. Periksa formulir dan pemetaan ulang.');
    }

    function read(control) {
      if (!control.choices) return control.element.value;
      const selected = control.choices.findIndex(choice => choice.getAttribute('aria-checked') === 'true');
      return selected < 0 ? '' : control.question.options[selected];
    }

    if (action === 'fill') {
      for (const [index, control] of controls.entries()) {
        const value = request.answers[index];
        if (read(control) === value) continue;
        if (control.choices) {
          const option = control.question.options.indexOf(value);
          if (option < 0) throw new Error(`Kosongkan draf lama pada “${control.question.title}” di tab Google Form.`);
          control.choices[option].click();
        } else {
          const prototype = control.element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control.element, value);
          control.element.dispatchEvent(new Event('input', { bubbles: true }));
          control.element.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
      // Allow the form's own input handlers to render their checked state.
      await new Promise(resolve => setTimeout(resolve, 80));
    }

    for (const [index, control] of controls.entries()) {
      if (read(control) !== request.answers[index]) throw new Error(`Isian “${control.question.title}” tidak cocok dengan pratinjau.`);
      if (!control.choices && !control.element.validity.valid) throw new Error(`“${control.question.title}” tidak lolos pemeriksaan Google Form.`);
    }
    if (action === 'send') {
      if (submit.hasAttribute('disabled') || submit.getAttribute('aria-disabled') === 'true') throw new Error('Tombol Kirim sedang tidak tersedia.');
      submit.click();
    }
    return true;
  }
  try {
    return { value: await run() };
  } catch (error) {
    return { error: error.message };
  }
}
