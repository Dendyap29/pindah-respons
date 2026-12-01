function parseFormUrl(value) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/^\/forms(?:\/u\/(\d+))?(\/d\/(?:e\/)?[\w-]+)\/(?:viewform|formResponse)\/?$/);
    if (url.origin === 'https://docs.google.com' && match) {
      return { origin: url.origin, path: match[2], account: match[1], authUser: url.searchParams.get('authuser') };
    }
  } catch {
    return null;
  }
  return null;
}

export function formUrl(value) {
  const form = parseFormUrl(value);
  return form ? `${form.origin}/forms${form.path}/viewform` : null;
}

export function formEntryUrl(value) {
  const form = parseFormUrl(value);
  if (!form) return null;
  const account = form.account ?? form.authUser;
  const accountPath = /^\d+$/.test(account ?? '') ? `/u/${account}` : '';
  return `${form.origin}/forms${accountPath}${form.path}/viewform`;
}

function normalize(value) {
  return String(value ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('id');
}

export function matchColumns(questions, headers) {
  return questions.map(({ title }) => {
    const matches = headers.flatMap((header, index) => normalize(title) === normalize(header) ? [index] : []);
    return matches.length === 1 ? matches[0] : null;
  });
}

export function prepareImport(questions, sheet, mapping) {
  const problems = [];
  for (const [index, question] of questions.entries()) {
    if (mapping[index] === null && question.required) problems.push(`Pilih kolom untuk “${question.title}”.`);
  }
  const rows = sheet.rows.map(({ number, values }) => {
    const rowProblems = [];
    const answers = questions.map((question, index) => {
      if (mapping[index] === null) return '';
      const value = values[mapping[index]] ?? '';
      if (!value.trim()) {
        if (question.required) rowProblems.push(`Baris ${number} belum mengisi “${question.title}”.`);
        return '';
      }
      if (question.type === 'text') return value;
      const choices = question.options.filter(option => normalize(option) === normalize(value));
      if (choices.length !== 1) {
        rowProblems.push(`Baris ${number} memiliki pilihan yang tidak cocok untuk “${question.title}”.`);
        return '';
      }
      return choices[0];
    });
    return { number, answers, problems: rowProblems };
  });
  if (!rows.length) problems.push('Lembar ini belum berisi baris respons.');
  if (mapping.every(column => column === null)) problems.push('Pilih setidaknya satu kolom untuk dikirim.');
  return { rows, problems };
}

export function questionLayout(questions) {
  // Array positions remain stable when Chrome serializes script arguments.
  return JSON.stringify(questions.map(({ title, required, type, options }) => [title, required, type, options]));
}

export function sameQuestions(left, right) {
  return questionLayout(left) === questionLayout(right);
}

export async function importKey(destination, questions, rows) {
  const contents = JSON.stringify([destination, questions, rows.map(row => row.answers)]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contents));
  return `run:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
