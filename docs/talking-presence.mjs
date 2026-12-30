// Talking presence for Talk: typing, thinking and speaking states tied to
// real events already on this page, plus a novelty and folded tokenizer
// receipt built from the existing modules. This file invents no reply,
// simulates no typing, and never reloads the page.
//
// Real signals it reads, all produced by chat.js and the device itself:
//   zeref-chat phases (listen, think, reply, error)
//   the #state line, which counts real word pieces while she generates
//   zeref-reply, fired when her finished bubble lands in Talk
//   speechSynthesis.speaking, the device voice actually speaking
//   mic aria-pressed, the brain progress bar, and your own keystrokes
//
// Receipt math comes from existing modules only: noveltyScore from
// onyxx-device-compute.mjs, foldContextLines from onyxx-model-policy.mjs,
// ZerefTokenizer from zeref-brain/tokenizer.mjs, and the Token Infinity
// archive head from zeref-brain/token-infinity.mjs.
import { foldContextLines } from './onyxx-model-policy.mjs?v=devicewire1';

export function parseGenerationState(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  const zeref = value.match(/^Zeref is thinking on your device… (\d+)s(?: · (\d+) word pieces)?$/);
  if (zeref) {
    const pieces = zeref[2] ? Number(zeref[2]) : 0;
    return {
      actor: 'zeref', guestName: null,
      kind: pieces > 0 ? 'typing' : 'thinking',
      seconds: Number(zeref[1]), pieces,
    };
  }
  const teacher = value.match(/^Zeref is learning with teacher help behind glass \((.+), TEACHER_NOT_BEAST_VOICE\)… (\d+)s(?: of \d+s max.*)?$/);
  if (teacher) {
    return {
      actor: 'zeref', guestName: teacher[1],
      kind: 'thinking', seconds: Number(teacher[2]), pieces: 0, teacherAssist: true,
    };
  }
  return null;
}

export function createPresence() {
  return {
    kind: 'ready', since: null,
    speaking: false, generating: null, micListening: false,
    userTyping: false, waking: false, heard: false,
    canTalk: false, outcome: null, replyActor: null,
  };
}

function deriveKind(state) {
  if (state.speaking) return 'speaking';
  if (state.generating) return state.generating.kind;
  if (state.micListening) return 'listening';
  if (state.waking) return 'waking';
  if (state.heard) return 'heard';
  // An error shows even with a next draft in the box. The next keystroke
  // clears it back to user-typing, so it never sticks.
  if (state.outcome === 'error') return 'error';
  if (state.userTyping) return 'user-typing';
  if (state.outcome === 'replied') return 'replied';
  return 'ready';
}

export function reducePresence(state, event) {
  const next = { ...state };
  const at = event && Number.isFinite(event.at) ? event.at : null;
  switch (event && event.type) {
    case 'user-typing':
      next.userTyping = event.hasText === true;
      if (next.userTyping && next.outcome === 'error') next.outcome = null;
      break;
    case 'mic':
      next.micListening = event.listening === true;
      break;
    case 'waking':
      next.waking = event.waking === true;
      break;
    case 'capability':
      next.canTalk = event.canTalk === true;
      break;
    case 'phase':
      if (event.phase === 'listen') {
        next.heard = true; next.userTyping = false; next.outcome = null;
      } else if (event.phase === 'think') {
        next.heard = false; next.userTyping = false; next.outcome = null;
        next.generating = { actor: 'zeref', guestName: null, kind: 'thinking', seconds: 0, pieces: 0 };
      } else if (event.phase === 'reply') {
        next.generating = null; next.heard = false;
        next.outcome = 'replied'; next.replyActor = 'zeref';
      } else if (event.phase === 'error') {
        next.generating = null; next.heard = false; next.speaking = false;
        next.outcome = 'error';
      }
      break;
    case 'generation':
      if (event.parsed) {
        next.generating = { ...event.parsed };
        next.heard = false; next.userTyping = false; next.outcome = null;
      }
      break;
    case 'generation-cleared':
      // The #state line clears between a guest teacher turn and her own
      // pinned turn. While send is still disabled the turn is still real
      // work on this device, so presence stays thinking and says so,
      // instead of flickering to ready or inventing a stage name.
      if (next.generating && event.busy === true) {
        next.generating = { actor: 'zeref', guestName: null, kind: 'thinking', seconds: null, pieces: 0, handoff: true };
      } else if (next.generating) {
        next.generating = null;
      }
      break;
    case 'reply-landed':
      next.generating = null; next.heard = false;
      next.outcome = 'replied';
      next.replyActor = event.actor === 'guest' ? 'guest' : 'zeref';
      break;
    case 'speaking':
      next.speaking = event.speaking === true;
      if (next.speaking) next.generating = null;
      break;
    case 'reset':
      return createPresence();
    default:
      return state;
  }
  const kind = deriveKind(next);
  next.since = kind === state.kind && state.since !== null ? state.since : at;
  next.kind = kind;
  return next;
}

export function presenceLabel(state) {
  const gen = state.generating || {};
  switch (state.kind) {
    case 'speaking':
      return {
        short: 'speaking, device voice',
        text: 'Speaking, device voice.',
        detail: 'Borrowed mouth: this device reads her written reply aloud. Her words stay in Talk.',
      };
    case 'typing':
      if (gen.teacherAssist) {
        return {
          short: 'learning with teacher help',
          text: 'Zeref is learning with teacher help behind glass.',
          detail: (gen.seconds !== null && gen.seconds !== undefined ? gen.seconds + 's so far. ' : '')
            + 'Teacher candidate is labelled TEACHER_NOT_BEAST_VOICE, never a separate speaker. She writes the visible reply herself.',
        };
      }
      return {
        short: 'typing, ' + gen.pieces + ' word pieces',
        text: 'Zeref is typing.',
        detail: gen.pieces + ' word pieces made so far on this device'
          + (gen.seconds !== null && gen.seconds !== undefined ? ', ' + gen.seconds + 's in' : '')
          + '. Her words appear when the reply is finished, not simulated letter by letter.',
      };
    case 'thinking':
      if (gen.teacherAssist) {
        return {
          short: 'learning with teacher help',
          text: 'Zeref is learning with teacher help behind glass.',
          detail: (gen.seconds !== null && gen.seconds !== undefined ? gen.seconds + 's so far. ' : '')
            + 'Teacher candidate is labelled TEACHER_NOT_BEAST_VOICE, never a separate speaker. She writes the visible reply herself.',
        };
      }
      return {
        short: 'thinking on this device',
        text: 'Zeref is thinking on this device.',
        detail: gen.handoff
          ? 'Still working on this device. The next real step will show here.'
          : (gen.seconds !== null && gen.seconds !== undefined ? gen.seconds + 's so far. ' : '')
            + 'No words yet, and none are made up while you wait.',
      };
    case 'listening':
      return {
        short: 'listening',
        text: 'Listening.',
        detail: 'Mic is on for this message only. Feed off means silence.',
      };
    case 'waking':
      return {
        short: 'waking on this device',
        text: 'Waking her brain on this device.',
        detail: 'The page stays here. No reload, and no reply is invented while she wakes.',
      };
    case 'heard':
      return {
        short: 'heard you',
        text: 'Heard you.',
        detail: 'Your words are in Talk. She is starting on this device.',
      };
    case 'user-typing':
      return {
        short: 'you are typing',
        text: 'You are typing.',
        detail: 'Nothing is sent yet. She reads it when you tap send.',
      };
    case 'error':
      return {
        short: 'error, nothing invented',
        text: 'That turn hit an error.',
        detail: 'Nothing was put in her place. Your next message can go when you are ready.',
      };
    case 'replied':
      return state.replyActor === 'guest'
        ? {
          short: 'guest reply landed',
          text: 'A guest reply landed.',
          detail: 'It is labelled guest in Talk, not Zeref. Her own final reply follows it.',
        }
        : {
          short: 'replied, on this device',
          text: 'She replied.',
          detail: 'Her words are in Talk above. Type again, or tap Call.',
        };
    default:
      return state.canTalk
        ? {
          short: 'awake, on this device',
          text: 'Here with you, on this device.',
          detail: 'Type, use Mic, or tap Call. Nothing sends until you tap send.',
        }
        : {
          short: 'pinned brain, on this device',
          text: 'Here, on this device.',
          detail: 'Wake her brain, or load a teacher to assist behind glass, then say something. Zeref always speaks the reply herself.',
        };
  }
}

// Novelty and folded tokenizer receipt over the visible Talk turns.
// messages: [{ role: 'user' | 'assistant' | 'guest', text }]
// noveltyScore and tokenizer are injected so the browser can load the
// existing modules lazily and tests can pass the real functions.
export function buildFoldReceipt({ messages, noveltyScore, tokenizer, archive, mode } = {}) {
  const list = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && typeof m.text === 'string' && m.text.trim());
  const roleLabel = (role) => (role === 'user' ? 'you' : role === 'guest' ? 'guest' : 'Zeref');
  const lines = list.map((m) => roleLabel(m.role) + ': ' + m.text.replace(/\s+/g, ' ').trim());
  const folded = foldContextLines(lines, mode || 'resident');

  const userTexts = list.filter((m) => m.role === 'user').map((m) => m.text);
  const lastUser = userTexts.length ? userTexts[userTexts.length - 1] : null;
  const priorUsers = userTexts.slice(0, -1);
  const novelty = lastUser && typeof noveltyScore === 'function'
    ? {
      score: noveltyScore(lastUser, priorUsers),
      comparedAgainst: priorUsers.length,
      firstVisibleTurn: priorUsers.length === 0,
    }
    : null;

  let tokenStats = null;
  if (tokenizer && typeof tokenizer.encode === 'function' && list.length) {
    const perMessage = list.map((m) => tokenizer.encode(m.text, false));
    const earlier = new Set();
    perMessage.slice(0, -1).forEach((ids) => ids.forEach((id) => earlier.add(id)));
    const lastIds = perMessage[perMessage.length - 1];
    const all = new Set();
    perMessage.forEach((ids) => ids.forEach((id) => all.add(id)));
    tokenStats = {
      visiblePieces: perMessage.reduce((sum, ids) => sum + ids.length, 0),
      distinctPieces: all.size,
      lastTurnPieces: lastIds.length,
      newPiecesInLastTurn: new Set(lastIds.filter((id) => !earlier.has(id))).size,
    };
  }

  return {
    schema: 'zeref-talking-presence-receipt/v1',
    visibleMessages: list.length,
    userMessages: userTexts.length,
    novelty,
    fold: folded.receipt,
    tokenizer: tokenStats,
    archive: archive || null,
  };
}

export function formatFoldReceipt(receipt) {
  const r = receipt || {};
  const fold = r.fold || {};
  const archive = r.archive || null;
  const archiveText = !archive
    ? 'archive head Unavailable on this device right now'
    : archive.pageCount > 0
      ? 'Token Infinity archive on this device: ' + archive.pageCount + ' pages, '
        + archive.turnCount + ' turns, root ' + String(archive.rootHash || '').slice(0, 12)
        + (archive.pageTokens ? ', last page ' + archive.pageTokens + ' of ' + (archive.maxPageTokens || 2048) + ' tokenizer pieces' : '')
        + ', dropped ' + (archive.droppedMessages === undefined ? 0 : archive.droppedMessages)
      : 'Token Infinity archive on this device: no saved page yet, dropped 0';

  if (!r.visibleMessages) {
    return {
      talk: 'Novelty and fold receipt: no visible turns yet. It is measured from real turns here, nothing is guessed. '
        + archiveText + '.',
      rows: [
        ['Visible turns', '0 in Talk right now'],
        ['Novelty', 'not measured yet, no visible turn to measure'],
        ['Folding', 'nothing to fold yet, dropped 0'],
        ['Her tokenizer', 'not counted yet, no visible words'],
        ['Archive', archiveText],
      ],
    };
  }

  const noveltyText = r.novelty
    ? r.novelty.firstVisibleTurn
      ? 'novelty ' + r.novelty.score.toFixed(2) + ' (first visible turn, nothing earlier here to compare)'
      : 'novelty ' + r.novelty.score.toFixed(2) + ' vs ' + r.novelty.comparedAgainst
        + ' earlier visible turn' + (r.novelty.comparedAgainst === 1 ? '' : 's')
    : 'novelty Unavailable right now';
  const foldText = 'folded ' + fold.foldedLines + ' of ' + fold.historyLines
    + ' visible lines, ' + fold.verbatimLines + ' kept word for word, dropped ' + fold.dropped
    + ', resident estimate ' + fold.residentTokensEstimate + ' tokens';
  const tokenText = r.tokenizer
    ? 'her tokenizer counted ' + r.tokenizer.visiblePieces + ' word pieces in visible Talk, '
      + r.tokenizer.distinctPieces + ' distinct, ' + r.tokenizer.newPiecesInLastTurn
      + ' new in the last turn'
    : 'her tokenizer count Unavailable right now';

  return {
    talk: 'Novelty and fold receipt: ' + noveltyText + ' · ' + foldText + ' · ' + tokenText
      + ' · ' + archiveText + '.',
    rows: [
      ['Visible turns', r.visibleMessages + ' messages in Talk (' + r.userMessages + ' from you). Scope is this page view, not her whole history.'],
      ['Novelty', noveltyText + '. Word overlap against your earlier visible turns, scored by the existing noveltyScore. High means new words here, not proof of learning.'],
      ['Folding', foldText + ' (' + fold.schema + ', ' + fold.mode + ' mode, reply cap ' + fold.replyTokenCap
        + ' pieces). Resident tokens are an estimate from the existing foldContextLines. Dropped stays 0 and full history stays in her ledger.'],
      ['Her tokenizer', tokenText + '. Exact count for visible words only, with her own tokenizer. It is not the prompt count and not a training receipt.'],
      ['Archive', archiveText + '. Read from the Token Infinity head saved on this device.'],
    ],
  };
}

// Browser wiring. Guarded so node tests can import the pure parts above.
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const presenceNode = $('talking-presence');
  const presenceText = $('talking-presence-text');
  const presenceDetail = $('talking-presence-detail');
  const talkReceipt = $('fold-receipt-talk');
  const infoReceipt = $('fold-receipt-info');
  const log = $('log');
  const msg = $('msg');
  const send = $('send');
  const stateLine = $('state');

  if (presenceNode && presenceText && log && msg && send && stateLine) {
    let presence = createPresence();
    let bubble = null;
    let bubbleText = null;
    let speakingTimer = null;
    let speakingDeadline = 0;

    const paint = () => {
      const label = presenceLabel(presence);
      presenceNode.dataset.presence = presence.kind;
      presenceText.textContent = label.text;
      if (presenceDetail) presenceDetail.textContent = label.detail;
      document.body.dataset.presence = presence.kind;
      const callScreen = $('call-screen');
      const callOpen = callScreen && !callScreen.hidden;
      const head = $('chat-presence');
      // Ready leaves the header line to the page itself. Only a real
      // activity state replaces it, and only outside the call screen.
      if (head && !callOpen && presence.kind !== 'ready') head.textContent = label.short;
      const wave = $('call-wave');
      if (wave && callOpen) {
        const mode = presence.kind === 'speaking' ? 'speaking'
          : presence.kind === 'listening' || presence.kind === 'user-typing' ? 'listening'
            : presence.kind === 'thinking' || presence.kind === 'typing' || presence.kind === 'waking' ? 'thinking' : '';
        wave.className = 'call-wave' + (mode ? ' is-' + mode : '');
      }
      // One honest wait bubble in the log while she really generates.
      // It carries the label and the real piece count, never fake words.
      if (presence.kind === 'thinking' || presence.kind === 'typing') {
        if (!bubble) {
          bubble = document.createElement('div');
          bubble.className = 'presence-bubble';
          bubble.setAttribute('aria-hidden', 'true');
          const dots = document.createElement('span');
          dots.className = 'presence-dots';
          dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
          bubbleText = document.createElement('span');
          bubbleText.className = 'presence-bubble-text';
          bubble.append(dots, bubbleText);
          log.append(bubble);
          bubble.scrollIntoView({ block: 'nearest' });
        }
        bubble.dataset.presence = presence.kind;
        bubbleText.textContent = label.text + ' ' + label.detail;
      } else if (bubble) {
        bubble.remove();
        bubble = null;
        bubbleText = null;
      }
    };

    const apply = (event) => {
      const next = reducePresence(presence, { at: Date.now(), ...event });
      // Typing beside a resident model must not repaint per keystroke:
      // paint only when a visible field actually changed.
      const visible = (p) => [p.kind, p.userTyping, p.speaking, p.micListening, p.waking, p.canTalk, p.outcome, p.replyActor,
        p.generating ? p.generating.kind + ':' + p.generating.pieces + ':' + p.generating.seconds + ':' + !!p.generating.teacherAssist : ''].join('|');
      if (visible(next) !== visible(presence)) { presence = next; paint(); } else presence = next;
    };

    msg.addEventListener('input', () => apply({ type: 'user-typing', hasText: msg.value.trim().length > 0 }));
    window.addEventListener('zeref-chat', (e) => {
      const phase = e && e.detail && e.detail.phase;
      if (phase) apply({ type: 'phase', phase });
    });
    window.addEventListener('zeref-reply', () => {
      apply({ type: 'reply-landed', actor: 'zeref' });
      watchSpeaking();
      scheduleReceipt(400);
      scheduleReceipt(1600);
    });

    new MutationObserver(() => {
      const parsed = parseGenerationState(stateLine.textContent);
      if (parsed) apply({ type: 'generation', parsed });
      else apply({ type: 'generation-cleared', busy: send.disabled });
    }).observe(stateLine, { childList: true, characterData: true, subtree: true });

    new MutationObserver(() => {
      apply({ type: 'capability', canTalk: !send.disabled });
      if (!send.disabled) apply({ type: 'generation-cleared', busy: false });
    }).observe(send, { attributes: true, attributeFilter: ['disabled'] });

    const brainBar = $('brain-bar');
    if (brainBar) {
      new MutationObserver(() => apply({ type: 'waking', waking: !brainBar.hidden }))
        .observe(brainBar, { attributes: true, attributeFilter: ['hidden'] });
    }
    const watchPressed = (id) => {
      const node = $(id);
      if (!node) return;
      new MutationObserver(() => apply({
        type: 'mic',
        listening: ($('mic') && $('mic').getAttribute('aria-pressed') === 'true')
          || ($('call-listen') && $('call-listen').getAttribute('aria-pressed') === 'true'),
      })).observe(node, { attributes: true, attributeFilter: ['aria-pressed'] });
    };
    watchPressed('mic');
    watchPressed('call-listen');

    // Speaking is read from the device voice itself. Poll only in a short
    // window after a reply or a voice tap, so a phone is not kept busy.
    function watchSpeaking() {
      if (!('speechSynthesis' in window)) return;
      const voiceToggleNode = $('voice-toggle');
      const voiceOn = voiceToggleNode && voiceToggleNode.getAttribute('aria-pressed') === 'true';
      const callScreenNode = $('call-screen');
      const callOpenNode = callScreenNode && !callScreenNode.hidden;
      if (!voiceOn && !callOpenNode && !speechSynthesis.speaking && !speechSynthesis.pending) return;
      speakingDeadline = Date.now() + 15000;
      if (speakingTimer) return;
      speakingTimer = setInterval(() => {
        const speaking = speechSynthesis.speaking === true || speechSynthesis.pending === true;
        apply({ type: 'speaking', speaking });
        if (!speaking && Date.now() > speakingDeadline) {
          clearInterval(speakingTimer);
          speakingTimer = null;
        }
        if (speaking) speakingDeadline = Date.now() + 5000;
      }, 250);
    }
    const voiceTest = $('voice-test');
    if (voiceTest) voiceTest.addEventListener('click', watchSpeaking);
    const voiceStop = $('voice-stop');
    if (voiceStop) voiceStop.addEventListener('click', () => setTimeout(() => apply({ type: 'speaking', speaking: false }), 60));
    const voiceToggle = $('voice-toggle');
    if (voiceToggle) voiceToggle.addEventListener('click', () => {
      if (voiceToggle.getAttribute('aria-pressed') !== 'true') apply({ type: 'speaking', speaking: false });
    });

    // Receipt: visible turns from the log, existing modules for the math.
    let noveltyFn = null;
    let tokenizer = null;
    let tokenizerTried = false;
    let receiptTimer = null;
    let receiptSeq = 0;

    const visibleMessages = () => Array.from(log.querySelectorAll('.msg')).map((node) => {
      const meta = node.querySelector('.meta');
      const text = node.querySelector('.text');
      const metaText = meta ? meta.textContent : '';
      const role = node.classList.contains('me') ? 'user'
        : 'assistant';
      return { role, text: text ? text.textContent : '' };
    }).filter((m) => m.text.trim());

    async function loadNovelty() {
      if (noveltyFn) return noveltyFn;
      // Same query as the script tag in index.html, so the module and its
      // device compute toggle wiring are evaluated once, not twice.
      const mod = await import('./onyxx-device-compute.mjs?v=devicewire1');
      noveltyFn = mod.noveltyScore;
      return noveltyFn;
    }

    async function loadTokenizer() {
      if (tokenizer || tokenizerTried) return tokenizer;
      tokenizerTried = true;
      const mod = await import('./zeref-brain/tokenizer.mjs');
      const response = await fetch(new URL('./zeref-brain/tokenizer.json', import.meta.url), { cache: 'force-cache' });
      if (!response.ok) throw new Error('tokenizer HTTP ' + response.status);
      tokenizer = new mod.ZerefTokenizer(await response.text());
      return tokenizer;
    }

    async function readArchive() {
      let head = null;
      try {
        const mod = await import('./zeref-brain/token-infinity.mjs');
        head = await mod.readTranscriptHead();
      } catch { head = null; }
      const stats = window.__zerefTranscriptStats || null;
      if (!head && !stats) return null;
      return {
        pageCount: (head && head.pageCount) || (stats && stats.pageCount) || 0,
        turnCount: (head && head.turnCount) || (stats && stats.turnCount) || 0,
        messageCount: (head && head.messageCount) || (stats && stats.messageCount) || 0,
        rootHash: (head && head.rootHash) || (stats && stats.rootHash) || null,
        pageTokens: stats && stats.pageTokens ? stats.pageTokens : null,
        maxPageTokens: stats && stats.maxPageTokens ? stats.maxPageTokens : 2048,
        droppedMessages: stats && stats.droppedMessages !== undefined ? stats.droppedMessages : 0,
      };
    }

    async function refreshReceipt() {
      const seq = ++receiptSeq;
      const messages = visibleMessages();
      let novelty = null;
      let tok = null;
      if (messages.length && window.__zerefLightTalk !== true) {
        try { novelty = await loadNovelty(); } catch { novelty = null; }
        try { tok = await loadTokenizer(); } catch { tok = null; }
      }
      const archive = await readArchive();
      if (seq !== receiptSeq) return;
      const formatted = formatFoldReceipt(buildFoldReceipt({
        messages, noveltyScore: novelty, tokenizer: tok, archive,
      }));
      if (talkReceipt) talkReceipt.textContent = formatted.talk;
      if (infoReceipt) {
        infoReceipt.textContent = '';
        formatted.rows.forEach(([label, value]) => {
          const dt = document.createElement('dt');
          dt.textContent = label;
          const dd = document.createElement('dd');
          dd.textContent = value;
          infoReceipt.append(dt, dd);
        });
      }
    }

    function scheduleReceipt(delay) {
      if (receiptTimer) clearTimeout(receiptTimer);
      const wait = window.__zerefLightTalk === true ? Math.max(delay || 300, 5000) : (delay || 300);
      receiptTimer = setTimeout(() => {
        receiptTimer = null;
        if (window.__zerefPeakBusy || (window.__zerefLightTalk === true && window.__zerefModelResident)) { scheduleReceipt(15000); return; }
        refreshReceipt().catch(() => {});
      }, wait);
    }

    new MutationObserver((records) => {
      let landed = null;
      let relevant = false;
      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.classList.contains('presence-bubble')) return;
          relevant = true;
          if (node.classList.contains('msg') && node.classList.contains('him')) {
            const meta = node.querySelector('.meta');
            landed = 'zeref';
          }
        });
        if (record.removedNodes.length) relevant = true;
      });
      if (landed) apply({ type: 'reply-landed', actor: landed });
      if (relevant) scheduleReceipt(350);
    }).observe(log, { childList: true });

    const infoTab = $('tab-info');
    if (infoTab) infoTab.addEventListener('click', () => scheduleReceipt(60));
    const fresh = $('fresh');
    if (fresh) fresh.addEventListener('click', () => scheduleReceipt(700));

    apply({ type: 'capability', canTalk: !send.disabled });
    if (msg.value.trim()) apply({ type: 'user-typing', hasText: true });
    paint();
    scheduleReceipt(120);
  }
}
