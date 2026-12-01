import { formEntryUrl, formUrl, importKey, matchColumns, prepareImport, questionLayout, sameQuestions } from './import.js';
import { interact } from './form-page.js';
import { readWorkbook } from './xlsx.js';

const ui = Object.fromEntries(Array.from(document.querySelectorAll('[id]'), el => [el.id, el]));
const params = new URLSearchParams(location.search);
const googleFormsAccess = { origins: ['https://docs.google.com/*'] };
const defaultMessages = ['Your response has been recorded', 'Respons Anda telah direkam', 'Tanggapan Anda telah direkam', 'Jawaban Anda telah direkam'];
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
let form;
let target;
let workbook;
let sheet;
let mapping;
let prepared;
let firstIndex = -1;
let sentBody;
let batch = null;
let key;
let journal = { done: [], pending: null };
let generation = 0;
let running = false;
let pause = false;
let connecting = false;

function el(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  return node;
}

async function onForm(action, values = {}, formTab = target) {
  const { tabId, destination } = formTab;
  const current = await chrome.tabs.get(tabId);
  if (formUrl(current.url) !== destination) throw new Error('Tab Google Form sudah berpindah. Hubungkan formulir lagi.');
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId }, func: interact,
    args: [action, { destination, title: form?.title, layout: form && questionLayout(form.questions), ...values }],
  });
  if (frame?.result?.error) throw Object.assign(new Error(frame.result.error), { code: frame.result.code });
  if (!frame?.result) throw new Error('Tab Google Forms belum bisa dibaca.');
  if (action === 'probe') return { ...frame.result.value, documentId: frame.documentId };
  return frame.result.value;
}

function heading(text) {
  const cell = el('th', text);
  cell.scope = 'col';
  return cell;
}

function makeTable(container) {
  const table = el('table');
  const titleRow = el('tr');
  titleRow.append(heading('Baris'), ...form.questions.map(question => heading(question.title)));
  table.createTHead().append(titleRow);
  const body = table.createTBody();
  container.replaceChildren(table);
  return body;
}

function appendRow(body, { number, answers }) {
  const row = body.insertRow();
  row.append(el('td', number), ...answers.map(value => el('td', value || '—')));
}

function availableRows() {
  if (firstIndex < 0) return [];
  const sent = new Set(journal.done);
  return prepared.rows.flatMap((_, index) => index >= firstIndex && !sent.has(index) ? [index] : []);
}

function selectBatch(available) {
  if (ui['send-mode'].value !== 'quantity') return available;
  const quantity = Number(ui['send-quantity'].value);
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= available.length
    ? available.slice(0, quantity) : null;
}

function problemsFor(indexes) {
  return prepared ? [...prepared.problems, ...indexes.flatMap(index => prepared.rows[index].problems)] : [];
}

function showPreview(available, problems) {
  if (!prepared) return;
  const total = prepared.rows.length;
  const visible = available.slice(0, 6);
  if (firstIndex < 0 && total > 0) {
    ui['preview-summary'].textContent = `Pilih nomor baris antara ${prepared.rows[0].number} dan ${prepared.rows[total - 1].number}.`;
  } else {
    const skipped = firstIndex > 0 ? ` ${firstIndex} baris sebelum nomor awal dilewati.` : '';
    const preview = visible.length ? ` Menampilkan ${visible.length} baris berikutnya.` : '';
    ui['preview-summary'].textContent = `${total} respons ditemukan. ${available.length} belum dikirim dalam rentang ini.${skipped}${preview}`;
  }
  ui.preview.hidden = visible.length === 0;
  if (visible.length) {
    const body = makeTable(ui.preview);
    for (const index of visible) appendRow(body, prepared.rows[index]);
  } else {
    ui.preview.replaceChildren();
  }
  ui.problems.hidden = problems.length === 0;
  ui.problems.open = problems.length > 0;
  ui['problem-summary'].textContent = `${problems.length} isian perlu diperiksa`;
  ui['problem-list'].replaceChildren(...problems.slice(0, 35).map(problem => el('li', problem)));
  if (problems.length > 35) ui['problem-list'].append(el('li', 'Daftar ini menampilkan 35 masalah pertama.'));
}

function showSent(reset) {
  const container = ui['sent-table'];
  const count = prepared ? journal.done.length : 0;
  ui['sent-summary'].textContent = !prepared ? 'Pilih file Excel untuk melihat catatan pengiriman.'
    : count ? `${count} respons sudah dikonfirmasi untuk file ini.` : 'Belum ada respons yang dikonfirmasi untuk file ini.';
  container.hidden = count === 0;
  if (!count) {
    sentBody = undefined;
    container.replaceChildren();
    return;
  }
  if (reset || !sentBody) sentBody = makeTable(container);
  for (const index of journal.done.slice(sentBody.rows.length)) appendRow(sentBody, prepared.rows[index]);
}

function showProgress(resetSent = false) {
  const available = availableRows();
  const selected = selectBatch(available);
  const problems = problemsFor(selected ?? []);
  const total = firstIndex < 0 ? 0 : prepared.rows.length - firstIndex;
  const accepted = firstIndex < 0 ? 0 : journal.done.filter(index => index >= firstIndex).length;
  const rowNumber = journal.pending === null ? null : prepared?.rows[journal.pending]?.number ?? null;
  const quantityMode = ui['send-mode'].value === 'quantity';
  ui['quantity-label'].hidden = !quantityMode;
  ui['send-quantity'].max = Math.max(1, available.length);
  ui['send-plan'].textContent = batch ? `${batch.confirmed} dari ${batch.total} respons pada pengiriman ini dikonfirmasi.`
    : !available.length ? 'Tidak ada respons tersisa dalam rentang ini.'
    : selected === null ? `Pilih jumlah antara 1 dan ${available.length}.`
    : `${selected.length} dari ${available.length} respons tersisa akan dikirim.`;
  ui.progress.max = Math.max(1, total);
  ui.progress.value = accepted;
  ui['progress-text'].textContent = `${accepted} respons dikonfirmasi`;
  ui['progress-count'].textContent = `${accepted} / ${total}`;
  const connected = target && formUrl(ui['destination-url'].value) === target.destination;
  ui.start.disabled = running || connecting || !connected || !key || problems.length > 0 || !selected?.length || rowNumber !== null;
  ui.start.textContent = running ? 'Sedang mengirim…' : selected?.length ? `Kirim ${selected.length} respons` : 'Kirim respons';
  ui.pause.hidden = !running;
  ui.pause.disabled = pause;
  ui.file.disabled = running || connecting;
  ui.sheet.disabled = running || connecting || !workbook;
  ui.confirmation.disabled = running;
  ui['destination-url'].disabled = running || connecting;
  ui['connect-button'].disabled = running || connecting;
  ui['connect-button'].textContent = connecting ? 'Menghubungkan…' : 'Hubungkan formulir';
  ui['send-mode'].disabled = running || rowNumber !== null;
  ui['send-quantity'].disabled = running || rowNumber !== null;
  ui['start-row'].disabled = running || rowNumber !== null || !prepared?.rows.length;
  for (const control of ui.mapping.querySelectorAll('select')) control.disabled = running;
  ui.uncertain.hidden = running || rowNumber === null;
  if (rowNumber !== null) ui['uncertain-detail'].textContent = `Status baris ${rowNumber} belum pasti. Periksa tab Respons di Google Forms sebelum menandainya.`;
  showPreview(available, problems);
  showSent(resetSent);
}

function refreshRange(resetSent = false) {
  const input = ui['start-row'];
  const startRow = input.value && input.validity.valid ? Number(input.value) : Infinity;
  firstIndex = prepared.rows.findIndex(row => row.number >= startRow);
  showProgress(resetSent);
}

async function refresh() {
  const current = ++generation;
  key = null;
  journal = { done: [], pending: null };
  prepared = prepareImport(form.questions, sheet, mapping);
  refreshRange(true);
  if (!prepared.rows.length) return;
  const nextKey = await importKey(target.destination, form.questions, prepared.rows);
  const stored = await chrome.storage.local.get(nextKey);
  if (current !== generation) return;
  key = nextKey;
  journal = stored[key] ?? journal;
  if (journal.startRow !== undefined) ui['start-row'].value = journal.startRow;
  refreshRange(true);
}

async function selectSheet(index) {
  const current = ++generation;
  const selected = await workbook.readSheet(index);
  if (current !== generation) return;
  sheet = selected;
  mapping = matchColumns(form.questions, sheet.headers);
  ui['start-row'].min = sheet.rows[0]?.number ?? 2;
  ui['start-row'].max = sheet.rows.at(-1)?.number ?? 2;
  ui['start-row'].value = ui['start-row'].min;
  ui['send-mode'].value = 'all';
  ui['send-quantity'].value = '1';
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

function clearWorkbook() {
  generation++;
  key = null;
  workbook = null;
  prepared = undefined;
  firstIndex = -1;
  journal = { done: [], pending: null };
  showSent(true);
  ui.sheet.disabled = true;
  ui.sheet.replaceChildren(new Option('Pilih file terlebih dahulu'));
  ui['mapping-card'].hidden = ui['preview-card'].hidden = ui['send-card'].hidden = true;
  ui['file-error'].hidden = true;
}

ui.file.addEventListener('change', async () => {
  clearWorkbook();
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

ui['start-row'].addEventListener('input', () => refreshRange());
ui['send-mode'].addEventListener('change', () => showProgress());
ui['send-quantity'].addEventListener('input', () => showProgress());

async function waitForPage(action, payload, accept, formTab = target) {
  const { tabId, destination } = formTab;
  let lastError;
  for (let attempt = 0; attempt < 60; attempt++) {
    const current = await chrome.tabs.get(tabId);
    if (current.url && current.url !== 'about:blank') {
      if (formUrl(current.url) !== destination) throw new Error('Tab Google Form tidak lagi berada di formulir tujuan.');
      try {
        const result = await onForm(action, payload, formTab);
        if (accept(result)) return result;
      } catch (error) {
        lastError = error;
      }
    }
    await wait(450);
  }
  throw lastError ?? new Error(action === 'probe'
    ? 'Formulir belum selesai dimuat. Periksa tautan, koneksi, dan akses akun Google kamu.'
    : 'Konfirmasi yang diharapkan belum terlihat di Google Forms.');
}

async function readyForm(previousDocumentId) {
  const seen = await waitForPage('probe', {}, page => page.ready && page.documentId !== previousDocumentId);
  if (seen.title !== form.title || !sameQuestions(seen.questions, form.questions)) {
    throw new Error('Formulir berubah. Buka kembali ekstensi untuk memuat pertanyaan terbaru.');
  }
  return seen;
}

async function save(next) {
  await chrome.storage.local.set({ [key]: next });
  journal = next;
  showProgress();
}

async function locked(task) {
  await navigator.locks.request(`form:${target.destination}`, { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('Formulir ini sedang digunakan di tab Pindah Respons lain.');
    const stored = await chrome.storage.local.get(key);
    journal = stored[key] ?? { done: [], pending: null };
    showProgress(true);
    await task();
  });
}

ui.start.addEventListener('click', async () => {
  if (ui.start.disabled) return;
  const { tabId, destination } = target;
  const startRow = Number(ui['start-row'].value);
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
  let rowNumber;
  let step;
  try {
    await locked(async () => {
      if (journal.pending !== null) throw new Error('Periksa status respons terakhir terlebih dahulu.');
      const available = availableRows();
      const selected = selectBatch(available);
      if (!available.length) throw new Error('Semua respons dalam rentang ini sudah dikonfirmasi.');
      if (!selected?.length || problemsFor(selected).length) throw new Error('Periksa jumlah dan pratinjau respons yang akan dikirim.');
      batch = { total: selected.length, confirmed: 0 };
      if (journal.startRow !== startRow) await save({ ...journal, startRow });
      else showProgress();
      const sent = new Set(journal.done);
      for (const index of selected) {
        if (pause) break;
        const row = prepared.rows[index];
        rowNumber = row.number;
        step = 'memeriksa formulir';
        ui['send-status'].textContent = `Memeriksa baris ${rowNumber}…`;
        const current = await chrome.tabs.get(tabId);
        if (formUrl(current.url) !== destination) throw new Error('Tab asal tidak lagi berada di formulir tujuan.');
        if (/\/formResponse\/?$/.test(new URL(current.url).pathname)) {
          await chrome.tabs.update(tabId, { url: formEntryUrl(current.url) });
        }
        const seen = await readyForm();
        if (pause) break;
        step = 'mengisi jawaban';
        ui['send-status'].textContent = `Mengisi baris ${rowNumber}…`;
        try {
          await onForm('fill', { answers: row.answers });
        } catch (error) {
          if (error.code !== 'answer-mismatch') throw error;
          if (pause) break;
          ui['send-status'].textContent = `Memuat ulang formulir dan mencoba baris ${rowNumber} lagi…`;
          if (formUrl((await chrome.tabs.get(tabId)).url) !== destination) {
            throw new Error('Tab Google Form sudah berpindah. Hubungkan formulir lagi.');
          }
          await chrome.tabs.reload(tabId);
          await readyForm(seen.documentId);
          if (pause) break;
          await onForm('fill', { answers: row.answers });
        }
        if (pause) break;
        // Record the attempted row before clicking. If the browser closes, the known response is never retried automatically.
        await save({ ...journal, done: [...sent], pending: index });
        step = 'mengirim dan menunggu konfirmasi';
        ui['send-status'].textContent = `Mengirim baris ${rowNumber}…`;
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
        batch.confirmed++;
        await save({ ...journal, done: [...sent], pending: null });
      }
      const summary = `${batch.confirmed} dari ${batch.total} respons dikonfirmasi pada pengiriman ini.`;
      ui['send-status'].textContent = batch.confirmed === batch.total ? summary : `Pengiriman dijeda. ${summary}`;
    });
  } catch (error) {
    const position = rowNumber === undefined ? 'Pengiriman berhenti.' : `Baris ${rowNumber} berhenti saat ${step}.`;
    ui['send-status'].textContent = `${position} ${error.message}`;
  } finally {
    running = false;
    pause = false;
    batch = null;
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
        await save({ ...journal, done, pending: null });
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

function applyForm(formTab, schema) {
  const sameForm = target?.destination === formTab.destination && form?.title === schema.title
    && sameQuestions(form.questions, schema.questions);
  if (!sameForm) {
    ui.file.value = '';
    clearWorkbook();
  }
  target = formTab;
  form = schema;
  ui['destination-url'].value = formTab.destination;
  ui['form-title'].textContent = schema.title;
  ui['form-title'].hidden = false;
  ui['form-link'].href = formTab.destination;
  ui['form-link'].hidden = false;
  ui['connect-status'].textContent = formTab.managed ? 'Formulir terhubung di tab latar belakang.' : 'Formulir terhubung.';
  ui.app.hidden = false;
}

ui['destination-url'].addEventListener('input', () => {
  ui['connect-status'].textContent = target && formUrl(ui['destination-url'].value) === target.destination
    ? 'Formulir terhubung.' : 'Klik Hubungkan formulir untuk memakai tautan ini.';
  showProgress();
});

ui['destination-form'].addEventListener('submit', async event => {
  event.preventDefault();
  if (running || connecting) return;
  const entered = ui['destination-url'].value.trim();
  const destination = formUrl(entered);
  const entry = formEntryUrl(entered);
  if (!destination || !entry) {
    ui['connect-status'].textContent = 'Masukkan tautan pengisian Google Form dari docs.google.com.';
    return;
  }
  connecting = true;
  showProgress();
  ui['connect-status'].textContent = 'Membuka formulir di tab latar belakang…';
  let nextTab;
  try {
    if (!await chrome.permissions.request(googleFormsAccess)) {
      throw new Error('Izin Google Forms diperlukan untuk membuka dan mengisi tab latar belakang.');
    }
    nextTab = await chrome.tabs.create({ url: entry, active: false });
    const candidate = { tabId: nextTab.id, destination, managed: true };
    const schema = await waitForPage('probe', {}, () => true, candidate);
    const previous = target;
    applyForm(candidate, schema);
    if (previous?.managed) {
      const oldTab = await chrome.tabs.get(previous.tabId).catch(() => null);
      if (formUrl(oldTab?.url) === previous.destination) await chrome.tabs.remove(previous.tabId).catch(() => {});
    }
  } catch (error) {
    if (nextTab?.id && target?.tabId !== nextTab.id) await chrome.tabs.remove(nextTab.id).catch(() => {});
    ui['connect-status'].textContent = error.message;
  } finally {
    connecting = false;
    showProgress();
  }
});

async function connectCurrentTab() {
  const tabId = Number(params.get('tab'));
  const destination = formUrl(params.get('form'));
  if (!destination || !Number.isInteger(tabId) || tabId < 1) return;
  const existing = { tabId, destination, managed: false };
  ui['destination-url'].value = destination;
  ui['connect-status'].textContent = 'Membaca tab Google Form…';
  connecting = true;
  showProgress();
  try {
    const schema = await onForm('probe', {}, existing);
    applyForm(existing, schema);
  } catch {
    ui['connect-status'].textContent = 'Klik Hubungkan formulir untuk membuka tautan ini di tab latar belakang.';
  } finally {
    connecting = false;
    showProgress();
  }
}

void connectCurrentTab();
