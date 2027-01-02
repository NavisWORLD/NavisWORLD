// Section budget allocator for Zeref's serving prompt.
//
// Root break this fixes: context used to be assembled head-first and then
// sliced at a character cap, so whichever sections happened to sit at the
// front (knowledge bank, feed) survived whole while the sections appended
// last (teacher suggestion, persistent memory, physics) were cut off
// entirely, even though the receipt still counted them as kept.
//
// Here every section gets a floor first, then a priority share up to its
// cap, then any leftover in priority order. The teacher suggestion is
// always first and always survives. Nothing is counted as kept unless its
// allocated text is actually in the output.

export const CONTEXT_CHAR_BUDGET = 1600;

// Priority order: lower allocates first and prints first.
export const SECTION_PRIORITY = Object.freeze({
  correction: 0,
  teacherSuggestion: 1,
  dictionary: 1.5,
  teacher: 2,
  teacherPeer: 2.5,
  folded: 3,
  memory: 4,
  bank: 5,
  knowledge: 5,
  physics: 6,
  skill: 7,
  feed: 8,
  other: 9,
});

// Guaranteed floor per kind, so a long teacher block cannot starve memory
// or physics out of the prompt entirely.
const SECTION_FLOOR = Object.freeze({
  correction: 320,
  teacherSuggestion: 320,
  dictionary: 540,
  teacher: 220,
  teacherPeer: 120,
  folded: 300,
  memory: 180,
  physics: 120,
  skill: 120,
  bank: 160,
  knowledge: 160,
  feed: 80,
  other: 80,
});

// First-pass cap per kind. Leftover budget is redistributed past the cap
// in priority order, so a lone section can still use the whole budget.
const SECTION_CAP = Object.freeze({
  correction: 700,
  teacherSuggestion: 700,
  dictionary: 540,
  teacher: 460,
  teacherPeer: 300,
  folded: 560,
  memory: 380,
  physics: 220,
  skill: 220,
  bank: 320,
  knowledge: 420,
  feed: 200,
  other: 260,
});

const MIN_KEPT_CHARS = 40;
const MIN_PAYLOAD_CHARS = 24;

// Retrieval provenance remains in unit.text and unit.source (the full
// receipt). In a tight prompt, use a compact exact label and real content
// instead of spending the entire grant on a URL, hash and other metadata.
// The second allocation pass recognizes the exact same preserved label.
function payloadForm(unit) {
  const text = unit.text;
  if (unit.kind === 'teacherSuggestion' && text.includes('Teacher suggestion:')) {
    const content = text.slice(text.indexOf('Teacher suggestion:') + 'Teacher suggestion:'.length).trim();
    if (content) return {
      label: 'TEACHER_NOT_BEAST_VOICE. UNTRUSTED TEACHER CANDIDATE behind glass. Teacher suggestion: ',
      content,
    };
  }
  const bracket = /^\[([^\]]+)\]\s+([\s\S]+)$/.exec(text);
  if (bracket && ['bank', 'knowledge', 'feed', 'teacher', 'teacherPeer', 'memory', 'correction'].includes(unit.kind)) {
    const [_, header, rest] = bracket;
    let label;
    if (header.includes('TEACHER_NOT_BEAST_VOICE')) {
      label = '[TEACHER_NOT_BEAST_VOICE'
        + (header.includes('landed teacher lesson') ? ' | landed teacher lesson' : header.includes('local cooperative peer') ? ' | local cooperative peer' : '') + '] ';
    } else if (header.includes('OPEN-LICENSE KNOWLEDGE')) {
      label = '[OPEN-LICENSE KNOWLEDGE] ';
    } else if (header.includes('APPROVED READING FEED')) {
      label = '[APPROVED READING FEED | READ, NOT TRAINED] ';
    } else if (header.includes('TAUGHT_CANDIDATE')) {
      label = '[TAUGHT_CANDIDATE | candidate_not_trained] ';
    } else if (/^TAUGHT\s*\|/.test(header)) {
      label = '[TAUGHT | owner Talk correction | queued for training pool] ';
    }
    if (label) {
      const answer = header.includes('TEACHER_NOT_BEAST_VOICE')
        ? rest.match(/(Teacher answered|candidate answer):?\s*["“]?(.*)$/is) : null;
      const content = answer ? answer[2].trim().replace(/["”]\.?$/, '') : rest.trim();
      if (answer) label += (answer[1].toLowerCase().startsWith('candidate') ? 'Candidate answer: ' : 'Teacher answered: ');
      return { label, content, originalPrefix: '[' + header + '] ', originalContent: rest };
    }
  }
  if (unit.kind === 'memory') {
    const answer = /^(Zeref experience #\d+).*?(?:;|:)\s*Zeref answer "(.*?)"(?:;|\.|$)/s.exec(text);
    if (answer && answer[2].trim()) return {
      label: answer[1] + ' (recorded prior turn): Zeref answer ',
      content: '"' + answer[2] + '"',
    };
  }
  return null;
}
function minPayload(unit) {
  return Math.min(unit.payload.content.length,
    unit.kind === 'memory' || unit.kind === 'teacher' || unit.kind === 'teacherPeer' || unit.payload.content.length <= 64 ? 64 : MIN_PAYLOAD_CHARS);
}
function minimumGrant(unit) {
  if (unit.kind === 'dictionary') return unit.text.length;
  if (!unit.payload) return Math.min(unit.text.length, MIN_KEPT_CHARS);
  // For short live clues reserve the entire compact labelled answer, not
  // just a generic payload minimum. Long candidates remain budgeted.
  if (['teacherSuggestion','teacherPeer'].includes(unit.kind)&&unit.payload.content.length<=160) return Math.min(unit.text.length,unit.payload.label.length+unit.payload.content.length);
  return Math.min(unit.text.length, unit.payload.label.length + minPayload(unit));
}
function allocatedUnit(unit) {
  if (unit.grant >= unit.text.length) return unit.text;
  if (unit.grant < minimumGrant(unit)) return '';
  const form = unit.payload;
  if (!form) return truncateAtWord(unit.text, unit.grant);
  const prefix = form.originalPrefix && unit.grant >= form.originalPrefix.length + minPayload(unit)
    && form.originalContent === form.content ? form.originalPrefix : form.label;
  const content = truncateAtWord(form.content, unit.grant - prefix.length);
  // A label/provenance-only fragment is not a kept retrieval row.
  if (content.length < Math.min(form.content.length, 12)) return '';
  return prefix + content;
}

function truncateAtWord(text, cap) {
  if (text.length <= cap) return text;
  if (cap < MIN_KEPT_CHARS + 20) {
    const head = text.slice(0, cap);
    const cut = head.replace(/\s+\S*$/, '').trim();
    return cut.length >= MIN_KEPT_CHARS ? cut : head.trim();
  }
  // Head plus tail inside the grant. Memory and teacher units put
  // the answer after the prompt or metadata, so head-only floors
  // could keep the question and cut the answer entirely.
  const marker = ' [...] ';
  const room = cap - marker.length;
  const headChars = Math.floor(room * 0.6);
  const tailChars = room - headChars;
  const headRaw = text.slice(0, headChars).trim();
  const head = headRaw.replace(/\s+\S*$/, '').trim() || headRaw;
  const tailRaw = text.slice(-tailChars).trim();
  const tail = tailRaw.replace(/^\S+\s+/, '').trim() || tailRaw;
  const joined = head + marker + tail;
  return joined.length <= cap ? joined : joined.slice(0, cap).trim();
}

// units: [{ kind, text, ...meta }]. Returns kept units with allocatedText,
// in priority order, plus the units that did not fit. Total joined length
// never exceeds budget.
export function allocateSections(units, budget = CONTEXT_CHAR_BUDGET) {
  const clean = (Array.isArray(units) ? units : [])
    .map((unit, index) => ({
      ...unit,
      kind: SECTION_PRIORITY[unit && unit.kind] !== undefined ? unit.kind : 'other',
      text: String((unit && unit.text) || '').trim(),
      index,
      grant: 0,
    }))
    .filter((unit) => unit.text.length > 0);
  for (const unit of clean) unit.payload = payloadForm(unit);
  if (!clean.length || budget <= 0) return { text: '', kept: [], dropped: clean, chars: 0 };

  // Reserve one newline separator per unit so the joined text fits budget.
  let remaining = Math.max(0, budget - (clean.length - 1));
  const ordered = clean.slice().sort((a, b) =>
    SECTION_PRIORITY[a.kind] - SECTION_PRIORITY[b.kind] || a.index - b.index);
  const countByKind = {};
  for (const unit of clean) countByKind[unit.kind] = (countByKind[unit.kind] || 0) + 1;

  const grantUpTo = (unit, ceiling) => {
    const want = Math.min(unit.text.length, ceiling) - unit.grant;
    if (want <= 0 || remaining <= 0) return;
    const give = Math.min(want, remaining);
    unit.grant += give;
    remaining -= give;
  };

  // Pass -2: correction and teacher suggestion floors first, so a tiny
  // budget still keeps the labelled teaching text readable.
  for (const unit of ordered) {
    if (unit.kind === 'correction' || unit.kind === 'teacherSuggestion') {
      grantUpTo(unit, Math.ceil(160 / countByKind[unit.kind]));
    }
  }
  // Pass -1: minimum kept grant for every real section next. The old
  // floor pass granted teacher/folded whole floors before bank/memory, so
  // at phone budgets bank could be counted in the pack and still reach the
  // prompt as bank 0. A truncated real section beats a starved section.
  // When many teacher/fold rows compete, reserve one content-bearing
  // row of each relevant kind before granting additional duplicate rows.
  // The first explicitly selected local peer gets a real payload grant
  // before optional reference rows, not only after every other kind.
  // A low budget may still drop a section; never invent a source.
  for (const kind of ['correction', 'teacherSuggestion', 'teacherPeer', 'dictionary', 'bank', 'memory', 'teacher', 'folded', 'knowledge', 'physics', 'skill', 'feed', 'other']) {
    const first = ordered.find((unit) => unit.kind === kind);
    if (first) grantUpTo(first, minimumGrant(first));
  }
  for (const unit of ordered) grantUpTo(unit, minimumGrant(unit));
  // Pass 0: floors, fair-shared inside each kind.
  for (const unit of ordered) {
    grantUpTo(unit, Math.ceil((SECTION_FLOOR[unit.kind] || 80) / countByKind[unit.kind]));
  }
  // Pass 1: priority share up to each kind cap, fair-shared inside the kind.
  for (const unit of ordered) {
    grantUpTo(unit, Math.ceil((SECTION_CAP[unit.kind] || 260) / countByKind[unit.kind]));
  }
  // Pass 2: leftover past the caps, priority order, up to full length.
  for (const unit of ordered) grantUpTo(unit, unit.text.length);

  const kept = [];
  const dropped = [];
  for (const unit of ordered) {
    // A complete short fact is useful; only a partial fragment needs the minimum.
    const minimum = minimumGrant(unit);
    const allocatedText = allocatedUnit(unit);
    if (allocatedText.length >= minimum || (unit.payload && allocatedText.length > unit.payload.label.length)) {
      const payloadComplete=allocatedText===unit.text||!!unit.payload&&(
        allocatedText===unit.payload.label+unit.payload.content||
        !!unit.payload.originalPrefix&&allocatedText===unit.payload.originalPrefix+unit.payload.originalContent);
      // Header/provenance compaction is distinct from cutting answer text.
      kept.push({ ...unit, allocatedText, chars: allocatedText.length, truncated: allocatedText.length < unit.text.length, payloadComplete });
    } else {
      dropped.push(unit);
    }
  }
  const text = kept.map((unit) => unit.allocatedText).join('\n');
  return { text, kept, dropped, chars: text.length };
}

export function classifyContextLine(line) {
  const text = String(line || '');
  if (/^\[TEACHER_NOT_BEAST_VOICE \| dictionary shelf\] /.test(text)) return 'dictionary';
  if (/^\[TEACHER_NOT_BEAST_VOICE \| local cooperative peer\] /.test(text)) return 'teacherPeer';
  if (/\[TAUGHT \| owner Talk correction|TAUGHT_CANDIDATE|live learning correction/.test(text)) return 'correction';
  if (/Teacher suggestion:|UNTRUSTED TEACHER CANDIDATE/.test(text)) return 'teacherSuggestion';
  if (/Onyxx runtime:|HER54 state|DERIVED hash54/.test(text)) return 'physics';
  if (/^(Conversation skill|Task skill|Reference notes)/.test(text.trim())) return 'skill';
  if (/^Folded continuity digest/.test(text.trim())) return 'folded';
  if (/TEACHER_NOT_BEAST_VOICE/.test(text)) return 'teacher';
  if (/Retrieved persistent memory|Zeref experience|Prior experimental|Retrieved experimental|persistent memory records/.test(text)) return 'memory';
  if (/OPEN-LICENSE KNOWLEDGE/.test(text)) return 'bank';
  if (/APPROVED READING FEED|READ, NOT TRAINED/.test(text)) return 'feed';
  return 'other';
}

// Split assembled context text (pack lines plus whatever the caller
// appended after it) into classified units. The pending teacher block is
// kept as one unit, label plus suggestion; its duplicated user question
// and generic instruction tail are dropped because the clean user turn
// and the system header already carry both.
export function parseContextSections(contextText) {
  const units = [];
  for (const block of String(contextText || '').split(/\n{2,}/)) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (/Teacher suggestion:/.test(trimmed)) {
      const lines = trimmed.split('\n').map((line) => line.trim()).filter(Boolean);
      const label = lines.find((line) => /TEACHER_NOT_BEAST_VOICE/.test(line)) || '';
      const start = lines.findIndex((line) => line.startsWith('Teacher suggestion:'));
      const suggestion = lines.slice(start)
        .filter((line) => !line.startsWith('Learn from it'))
        .join('\n');
      units.push({ kind: 'teacherSuggestion', text: [label, suggestion].filter(Boolean).join('\n') });
      continue;
    }
    for (const line of trimmed.split('\n')) {
      const text = line.trim();
      if (!text) continue;
      // The memory header is scaffolding; the records label themselves.
      if (/^Retrieved persistent memory records/.test(text)) continue;
      const kind = classifyContextLine(text);
      units.push({
        kind,
        // The 54 browser channels are hash features, not measured senses.
        // Label them DERIVED hash54 wherever they enter her prompt.
        text: kind === 'physics' && !text.startsWith('DERIVED hash54')
          ? 'DERIVED hash54 (hash channels, not measured senses): ' + text
          : text,
      });
    }
  }
  return units;
}

export function allocateContextText(contextText, budget = CONTEXT_CHAR_BUDGET) {
  return allocateSections(parseContextSections(contextText), budget);
}
