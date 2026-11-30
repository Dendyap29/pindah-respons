const MAX_FILE = 25 * 1024 * 1024;
const MAX_COMPONENT = 35 * 1024 * 1024;
const REL_ID = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function openZip(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 22) throw new Error('File ini bukan lembar Excel .xlsx yang valid.');
  const decoder = new TextDecoder();
  const entries = new Map();
  let end = view.byteLength - 22;
  const lower = Math.max(0, end - 0xffff);
  while (end >= lower && (view.getUint32(end, true) !== 0x06054b50 || end + 22 + view.getUint16(end + 20, true) !== view.byteLength)) end--;
  if (end < lower) throw new Error('File ini bukan lembar Excel .xlsx yang valid.');
  const count = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw new Error('Struktur file Excel rusak.');
    const nameLength = view.getUint16(cursor + 28, true);
    const name = decoder.decode(new Uint8Array(buffer, cursor + 46, nameLength));
    entries.set(name, {
      flags: view.getUint16(cursor + 8, true),
      method: view.getUint16(cursor + 10, true),
      compressed: view.getUint32(cursor + 20, true),
      size: view.getUint32(cursor + 24, true),
      offset: view.getUint32(cursor + 42, true),
    });
    cursor += 46 + nameLength + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  async function xml(name) {
    const entry = entries.get(name);
    if (!entry) return null;
    if (entry.flags & 1) throw new Error('Buka proteksi kata sandi file Excel terlebih dahulu.');
    const start = entry.offset;
    if (entry.size > MAX_COMPONENT || start + 30 > view.byteLength || view.getUint32(start, true) !== 0x04034b50) {
      throw new Error('Salah satu bagian Excel terlalu besar atau rusak.');
    }
    const offset = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    const bytes = new Uint8Array(buffer, offset, entry.compressed);
    let text;
    if (entry.method === 0) {
      text = decoder.decode(bytes);
    } else if (entry.method === 8) {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      let read = 0;
      text = '';
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        read += part.value.length;
        if (read > MAX_COMPONENT || read > entry.size) {
          await reader.cancel();
          throw new Error('Ukuran bagian Excel tidak cocok.');
        }
        text += decoder.decode(part.value, { stream: true });
      }
      text += decoder.decode();
    } else {
      throw new Error('Format kompresi Excel ini belum didukung.');
    }
    if (/<!DOCTYPE/i.test(text)) throw new Error('Struktur XML Excel tidak didukung.');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('Bagian XML Excel tidak valid.');
    return doc;
  }
  return { xml };
}

const elements = (root, name) => Array.from(root?.getElementsByTagNameNS('*', name) ?? []);
const child = (root, name) => Array.from(root?.children ?? []).find(node => node.localName === name);
const textRuns = (root) => elements(root, 't').filter(node => node.parentElement.localName !== 'rPh').map(node => node.textContent).join('');

function cellColumn(reference) {
  const letters = reference?.match(/^[A-Z]+/)?.[0] ?? '';
  return [...letters].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function readCell(cell, strings, formats) {
  const kind = cell.getAttribute('t');
  const value = child(cell, 'v')?.textContent ?? '';
  if (kind === 'inlineStr') return textRuns(child(cell, 'is'));
  if (kind === 's') return strings[Number(value)] ?? '';
  if (kind === 'e') return '';
  if (kind === 'b') return value === '1' ? 'TRUE' : 'FALSE';
  const format = formats[Number(cell.getAttribute('s') || 0)] ?? '';
  if ((!kind || kind === 'n') && /^0{2,32}$/.test(format) && /^\d+$/.test(value)) {
    return value.padStart(format.length, '0');
  }
  return value;
}

export async function readWorkbook(file) {
  if (file.size > MAX_FILE) throw new Error('Pilih file .xlsx berukuran paling besar 25 MB.');
  const zip = openZip(await file.arrayBuffer());
  const [workbook, relationships, shared, styles] = await Promise.all([
    zip.xml('xl/workbook.xml'), zip.xml('xl/_rels/workbook.xml.rels'), zip.xml('xl/sharedStrings.xml'), zip.xml('xl/styles.xml'),
  ]);
  if (!workbook || !relationships) throw new Error('Workbook Excel tidak ditemukan.');
  const targets = new Map(elements(relationships, 'Relationship').filter(entry => (
    entry.getAttribute('Type')?.endsWith('/worksheet') && entry.getAttribute('TargetMode') !== 'External'
  )).map(entry => [entry.getAttribute('Id'), entry.getAttribute('Target')]));
  const strings = elements(shared, 'si').map(textRuns);
  const numberFormats = new Map(elements(styles, 'numFmt').map(node => [node.getAttribute('numFmtId'), node.getAttribute('formatCode')]));
  const formats = Array.from(child(styles?.documentElement, 'cellXfs')?.children ?? []).map(node => numberFormats.get(node.getAttribute('numFmtId')));
  const sheets = elements(workbook, 'sheet').flatMap(sheet => {
    const target = targets.get(sheet.getAttributeNS(REL_ID, 'id') || sheet.getAttribute('r:id'));
    if (!target) return [];
    const path = new URL(target, 'https://workbook.invalid/xl/workbook.xml');
    if (path.origin !== 'https://workbook.invalid') return [];
    return [{ name: sheet.getAttribute('name'), path: path.pathname.slice(1) }];
  });
  if (!sheets.length) throw new Error('Workbook ini tidak memiliki lembar yang bisa dibaca.');

  async function readSheet(index) {
    const doc = await zip.xml(sheets[index].path);
    if (!doc) throw new Error('Lembar yang dipilih tidak ditemukan.');
    const lines = elements(child(doc.documentElement, 'sheetData'), 'row').flatMap((row, rowIndex) => {
      const values = [];
      for (const cell of elements(row, 'c')) {
        const index = cellColumn(cell.getAttribute('r'));
        if (index >= 0 && index < 16384) values[index] = readCell(cell, strings, formats);
      }
      if (!values.some(value => value.trim())) return [];
      return [{ number: Number(row.getAttribute('r')) || rowIndex + 1, values }];
    });
    if (!lines.length) return { headers: [], rows: [] };
    const [heading, ...rows] = lines;
    const headers = Array.from(heading.values, value => value?.trim() ?? '');
    if (!headers.some(Boolean)) throw new Error('Judul kolom Excel tidak ditemukan.');
    return { headers, rows: rows.filter(row => headers.some((title, index) => title && row.values[index]?.trim())) };
  }
  return { sheets, readSheet };
}
