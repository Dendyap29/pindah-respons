export function formUrl(value) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/^(\/forms\/d\/(?:e\/)?[\w-]+)\/(?:viewform|formResponse)\/?$/);
    if (url.origin === 'https://docs.google.com' && match) {
      return `${url.origin}${match[1]}/viewform`;
    }
  } catch {
    return null;
  }
  return null;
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
  let problemCount = 0;
  const report = (message) => {
    problemCount++;
    if (problems.length < 35) problems.push(message);
  };

  for (const [index, question] of questions.entries()) {
    if (mapping[index] === null && question.required) report(`Pilih kolom untuk “${question.title}”.`);
  }
  const rows = sheet.rows.map(({ number, values }) => {
    const answers = questions.map((question, index) => {
      if (mapping[index] === null) return '';
      const value = values[mapping[index]] ?? '';
      if (!value.trim()) {
        if (question.required) report(`Baris ${number} belum mengisi “${question.title}”.`);
        return '';
      }
      if (question.type === 'text') return value;
      const choices = question.options.filter(option => normalize(option) === normalize(value));
      if (choices.length !== 1) {
        report(`Baris ${number} memiliki pilihan yang tidak cocok untuk “${question.title}”.`);
        return '';
      }
      return choices[0];
    });
    return { number, answers };
  });
  if (!rows.length) report('Lembar ini belum berisi baris respons.');
  if (mapping.every(column => column === null)) report('Pilih setidaknya satu kolom untuk dikirim.');
  return { rows, problems, problemCount };
}

export function sameQuestions(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export async function importKey(destination, questions, rows) {
  const contents = JSON.stringify([destination, questions, rows.map(row => row.answers)]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contents));
  return `run:${Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
