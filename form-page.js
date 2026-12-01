// Chrome copies this function into the active tab, so its helpers live inside it.
export async function interact(action, request) {
  async function run() {
    const text = (value) => String(value ?? '').replace(/\s+/gu, ' ').trim();
    const destination = new URL(request.destination);
    const base = destination.pathname.replace(/\/viewform$/, '');
    const current = location.pathname.replace(/^\/forms\/u\/\d+\//, '/forms/').replace(/\/$/, '');
    const onForm = location.origin === destination.origin && current === `${base}/viewform`;
    const onResponse = location.origin === destination.origin && current === `${base}/formResponse`;
    const visible = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
    const formElement = () => document.querySelector('form#mG61Hd');
    const formTitle = () => text(document.querySelector('[role="heading"][aria-level="1"], h1')?.innerText);

    if (action === 'state') {
      if (!onForm && !onResponse) return 'outside';
      const form = formElement();
      const body = document.body.innerText;
      if (!form && onResponse && formTitle() === request.title && request.messages.some(message => text(body).includes(text(message)))) return 'accepted';
      if (form) return 'form';
      return 'unknown';
    }

    function inspect() {
      const form = formElement();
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
      const title = formTitle();
      const questions = controls.map(({ question }) => question);
      if (!title || !questions.length) throw new Error('Pertanyaan Google Form belum terbaca.');
      if (action !== 'probe') {
        const layout = JSON.stringify(questions.map(({ title, required, type, options }) => [title, required, type, options]));
        if (title !== request.title || layout !== request.layout) {
          throw new Error('Pertanyaan atau pilihan formulir berubah. Periksa formulir dan pemetaan ulang.');
        }
      }
      return { title, questions, controls, submit };
    }

    function read(control) {
      if (!control.choices) return control.element.value;
      const selected = control.choices.findIndex(choice => choice.getAttribute('aria-checked') === 'true');
      return selected < 0 ? '' : control.question.options[selected];
    }

    function fillMismatches(controls, useLabel) {
      for (const [index, control] of controls.entries()) {
        const value = request.answers[index];
        if (read(control) === value) continue;
        if (control.choices) {
          const option = control.question.options.indexOf(value);
          if (option < 0) throw new Error(`Kosongkan draf lama pada “${control.question.title}” di tab Google Form.`);
          const choice = control.choices[option];
          if (choice.hasAttribute('disabled') || choice.getAttribute('aria-disabled') === 'true') continue;
          const label = useLabel ? choice.closest('label') : null;
          const radios = label?.querySelectorAll('[role="radio"]');
          if (label && control.element.contains(label) && radios.length === 1 && radios[0] === choice) {
            label.click();
          } else {
            choice.click();
          }
        } else {
          const prototype = control.element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control.element, value);
          control.element.dispatchEvent(new Event('input', { bubbles: true }));
          control.element.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }

    let view = inspect();
    if (action === 'probe') return { title: view.title, questions: view.questions, ready: onForm && document.readyState === 'complete' };
    if (action === 'fill') {
      let matchingReads = 0;
      for (let check = 0; check < 32; check++) {
        if (view.controls.every((control, index) => read(control) === request.answers[index])) {
          matchingReads++;
          if (matchingReads === 2) break;
        } else {
          matchingReads = 0;
          if (check % 5 === 0) fillMismatches(view.controls, check % 10 === 5);
        }
        // Google Forms may replace the radio elements while restoring a draft.
        await new Promise(resolve => setTimeout(resolve, 120));
        view = inspect();
      }
    }

    for (const [index, control] of view.controls.entries()) {
      if (read(control) !== request.answers[index]) {
        throw Object.assign(new Error(`Isian “${control.question.title}” tidak cocok dengan pratinjau.`), { code: 'answer-mismatch' });
      }
      if (!control.choices && !control.element.validity.valid) throw new Error(`“${control.question.title}” tidak lolos pemeriksaan Google Form.`);
    }
    if (action === 'send') {
      if (view.submit.hasAttribute('disabled') || view.submit.getAttribute('aria-disabled') === 'true') throw new Error('Tombol Kirim sedang tidak tersedia.');
      view.submit.click();
    }
    return true;
  }
  try {
    return { value: await run() };
  } catch (error) {
    return { error: error.message, code: error.code };
  }
}
