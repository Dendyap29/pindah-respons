import { formUrl, importKey, matchColumns, prepareImport, sameQuestions } from './import.js';
import { interact } from './form-page.js';
import { readWorkbook } from './xlsx.js';

const ui = Object.fromEntries(Array.from(document.querySelectorAll('[id]'), el => [el.id, el]));
const params = new URLSearchParams(location.search);
const tabId = Number(params.get('tab'));
const destination = formUrl(params.get('form'));
const defaultMessages = ['Your response has been recorded', 'Respons Anda telah direkam', 'Tanggapan Anda telah direkam', 'Jawaban Anda telah direkam'];
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let form;
let workbook;
let sheet;
let mapping;
let prepared;
let key;
let journal = { done: [], pending: null };
let generation = 0;
let running = false;
let pause = false;

function el(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

async function onForm(action, values = {}) {
  const current = await chrome.tabs.get(tabId);
  if (formUrl(current.url) !== destination) throw new Error('Tab asal sudah berpindah. Buka formulir tujuan dan klik ekstensi lagi.');
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId }, func: interact,
    args: [action, { destination, title: form?.title, questions: form?.questions, ...values }],
  });
  if (frame?.result?.error) throw new Error(frame.result.error);
  if (!frame?.result) throw new Error('Tab Google Forms belum bisa dibaca.');
  return frame.result.value;
}

function heading(text) {
  const cell = el('th', text);
  cell.scope = 'col';
  return cell;
}

function showPreview() {
  const rows = prepared.rows;
  ui['preview-summary'].textContent = `${rows.length} respons ditemukan. Menampilkan ${Math.min(rows.length, 6)} baris pertama.`;
  const table = el('table');
  const titleRow = el('tr');
  titleRow.append(heading('Baris'), ...form.questions.map(question => heading(question.title)));
  table.createTHead().append(titleRow);
  const body = table.createTBody();
  for (const { number, answers } of rows.slice(0, 6)) {
    const row = body.insertRow();
    row.append(el('td', number), ...answers.map(value => el('td', value || '—')));
  }
  ui.preview.replaceChildren(table);
  ui.problems.hidden = prepared.problemCount === 0;
  ui.problems.open = prepared.problemCount > 0;
  ui['problem-summary'].textContent = `${prepared.problemCount} isian perlu diperiksa`;
  ui['problem-list'].replaceChildren(...prepared.problems.map(problem => el('li', problem)));
  if (prepared.problemCount > prepared.problems.length) ui['problem-list'].append(el('li', 'Daftar ini menampilkan 35 masalah pertama.'));
}

function showProgress() {
  const total = prepared?.rows.length ?? 0;
  const accepted = journal.done.length;
  const rowNumber = journal.pending === null ? null : prepared?.rows[journal.pending]?.number;
  ui.progress.max = Math.max(1, total);
  ui.progress.value = accepted;
  ui['progress-text'].textContent = `${accepted} respons dikonfirmasi`;
  ui['progress-count'].textContent = `${accepted} / ${total}`;
  ui.start.disabled = running || !key || Boolean(prepared?.problemCount) || accepted === total || rowNumber !== null;
  ui.start.textContent = total > 0 && accepted === total ? 'Pengiriman selesai' : accepted > 0 ? 'Lanjutkan pengiriman' : 'Kirim respons';
  ui.pause.hidden = !running;
  ui.pause.disabled = pause;
  ui.file.disabled = running;
  ui.sheet.disabled = running || !workbook;
  ui.confirmation.disabled = running;
  for (const control of ui.mapping.querySelectorAll('select')) control.disabled = running;
  ui.uncertain.hidden = running || rowNumber === null;
  if (rowNumber !== null) ui['uncertain-detail'].textContent = `Status baris ${rowNumber} belum pasti. Periksa tab Respons di Google Forms sebelum menandainya.`;
}

async function refresh() {
  const current = ++generation;
  key = null;
  journal = { done: [], pending: null };
  prepared = prepareImport(form.questions, sheet, mapping);
  showPreview();
  showProgress();
  if (prepared.problemCount) return;
  const nextKey = await importKey(destination, form.questions, prepared.rows);
  const stored = await chrome.storage.local.get(nextKey);
  if (current !== generation) return;
  key = nextKey;
  journal = stored[key] ?? journal;
  showProgress();
}

async function selectSheet(index) {
  const current = ++generation;
  const selected = await workbook.readSheet(index);
  if (current !== generation) return;
  sheet = selected;
  mapping = matchColumns(form.questions, sheet.headers);
  ui.mapping.replaceChildren(...form.questions.map((question, index) => {
    const row = el('div');
    row.className = 'mapping-row';
    const label = el('label', question.title);
    label.htmlFor = `column-${index}`;
    label.append(el('small', question.required ? 'Wajib' : 'Opsional'));
    const select = el('select');
    select.id = label.htmlFor;
    select.add(new Option(question.required ? 'Pilih judul kolom' : 'Lewati pertanyaan', ''));
    sheet.headers.forEach((header, column) => {
      if (header) select.add(new Option(`${header} (kolom ${column + 1})`, column));
    });
    select.value = mapping[index] === null ? '' : String(mapping[index]);
    select.addEventListener('change', () => {
      mapping[index] = select.value === '' ? null : Number(select.value);
      void refresh().catch(showFileError);
    });
    row.append(label, select);
    return row;
  }));
  ui['mapping-card'].hidden = ui['preview-card'].hidden = ui['send-card'].hidden = false;
  ui['send-status'].textContent = '';
  await refresh();
}

function showFileError(error) {
  ui['file-error'].hidden = false;
  ui['file-error'].textContent = error.message;
}

ui.file.addEventListener('change', async () => {
  generation++;
  key = null;
  workbook = null;
  ui.sheet.disabled = true;
  ui.sheet.replaceChildren(new Option('Pilih file terlebih dahulu'));
  ui['mapping-card'].hidden = ui['preview-card'].hidden = ui['send-card'].hidden = true;
  ui['file-error'].hidden = true;
  const file = ui.file.files[0];
  if (!file) return;
  try {
    const loaded = await readWorkbook(file);
    if (ui.file.files[0] !== file) return;
    workbook = loaded;
    ui.sheet.replaceChildren(...workbook.sheets.map(({ name }, index) => new Option(name, index)));
    const responses = workbook.sheets.findIndex(({ name }) => /^(form responses|respons formulir|tanggapan formulir)/i.test(name));
    ui.sheet.value = String(Math.max(0, responses));
    ui.sheet.disabled = false;
    await selectSheet(Number(ui.sheet.value));
  } catch (error) {
    if (ui.file.files[0] === file) showFileError(error);
  }
});

ui.sheet.addEventListener('change', () => {
  ui['file-error'].hidden = true;
  key = null;
  showProgress();
  void selectSheet(Number(ui.sheet.value)).catch(showFileError);
});

async function waitForPage(action, payload, accept) {
  let lastError;
  for (let attempt = 0; attempt < 26; attempt++) {
    const current = await chrome.tabs.get(tabId);
    if (current.url && formUrl(current.url) !== destination) throw new Error('Tab asal tidak lagi berada di formulir tujuan.');
    if (current.status === 'complete') {
      try {
        const result = await onForm(action, payload);
        if (accept(result)) return result;
      } catch (error) {
        lastError = error;
      }
    }
    await wait(450);
  }
  throw lastError ?? new Error('Konfirmasi yang diharapkan belum terlihat di Google Forms.');
}

async function save(next) {
  await chrome.storage.local.set({ [key]: next });
  journal = next;
  showProgress();
}

async function locked(task) {
  await navigator.locks.request(`form:${destination}`, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('Formulir ini sedang digunakan di tab Pindah Respons lain.');
    const stored = await chrome.storage.local.get(key);
    journal = stored[key] ?? { done: [], pending: null };
    showProgress();
    await task();
  });
}

ui.start.addEventListener('click', async () => {
  if (ui.start.disabled) return;
  const custom = ui.confirmation.value.trim();
  const messages = [...defaultMessages, ...(custom ? [custom] : [])];
  if (custom && custom.length < 8) {
    ui['send-status'].textContent = 'Gunakan minimal delapan karakter dari pesan konfirmasi.';
    ui.confirmation.focus();
    return;
  }
  running = true;
  pause = false;
  showProgress();
  try {
    await locked(async () => {
      if (journal.pending !== null) throw new Error('Periksa status respons terakhir terlebih dahulu.');
      const sent = new Set(journal.done);
      for (const [index, row] of prepared.rows.entries()) {
        if (pause) break;
        if (sent.has(index)) continue;
        ui['send-status'].textContent = `Memeriksa baris ${row.number}…`;
        await chrome.tabs.update(tabId, { url: destination });
        const seen = await waitForPage('probe', {}, () => true);
        if (seen.title !== form.title || !sameQuestions(seen.questions, form.questions)) throw new Error('Formulir berubah. Buka kembali ekstensi untuk memuat pertanyaan terbaru.');
        await onForm('fill', { answers: row.answers });
        if (pause) break;
        // Record the attempted row before clicking. If the browser closes, the known response is never retried automatically.
        await save({ done: [...sent], pending: index });
        ui['send-status'].textContent = `Mengirim baris ${row.number}…`;
        let clickError;
        try {
          await onForm('send', { answers: row.answers });
        } catch (error) {
          clickError = error;
        }
        try {
          await waitForPage('state', { messages }, state => state === 'accepted');
        } catch (error) {
          throw clickError ?? error;
        }
        sent.add(index);
        await save({ done: [...sent], pending: null });
      }
      ui['send-status'].textContent = journal.done.length === prepared.rows.length
        ? 'Semua respons telah dikonfirmasi.' : 'Pengiriman dijeda.';
    });
  } catch (error) {
    ui['send-status'].textContent = `Pengiriman berhenti. ${error.message}`;
  } finally {
    running = false;
    pause = false;
    showProgress();
  }
});

ui.pause.addEventListener('click', () => {
  pause = true;
  showProgress();
});

for (const [id, accepted] of [['mark-accepted', true], ['mark-absent', false]]) {
  ui[id].addEventListener('click', async () => {
    if (!key || running || journal.pending === null) return;
    const expected = journal.pending;
    running = true;
    showProgress();
    try {
      await locked(async () => {
        if (journal.pending !== expected) return;
        const done = accepted ? [...journal.done, expected] : journal.done;
        await save({ done, pending: null });
        ui['send-status'].textContent = accepted ? 'Baris ditandai sudah diterima.' : 'Baris akan dicoba saat pengiriman dilanjutkan.';
      });
    } catch (error) {
      ui['send-status'].textContent = error.message;
    } finally {
      running = false;
      showProgress();
    }
  });
}

async function connect() {
  if (!destination || !Number.isInteger(tabId) || tabId < 1) {
    ui['form-title'].textContent = 'Buka tautan pengisian Google Form, lalu klik ekstensi di tab tersebut.';
    return;
  }
  ui['form-link'].href = destination;
  ui['form-link'].hidden = false;
  try {
    form = await onForm('probe');
    ui['form-title'].textContent = form.title;
    ui.app.hidden = false;
  } catch (error) {
    ui['form-title'].textContent = error.message;
  }
}

void connect();
