/* RwebHook — script.js
   Loaded with <script src="script.js" defer> from rwebhook.html.
   Everything runs locally in your browser. The only thing persisted is
   your list of embed samples, in localStorage (never uploaded anywhere). */

'use strict';

/* ---------------------------------------------------------------- helpers */
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));

const toast = m => {
  const t = $('toast');
  t.textContent = m;
  t.style.display = 'block';
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.style.display = 'none'), 2400);
};

function fallbackCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
const copyText = text =>
  navigator.clipboard && window.isSecureContext
    ? navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text))
    : Promise.resolve(fallbackCopy(text));

/* ------------------------------------------------------- webhook URL rules */
/* Normalise anything the user pastes:
   - trims whitespace, surrounding quotes and inner line breaks
   - adds https:// when the scheme is missing
   - http -> https, discordapp.com -> discord.com (ptb/canary kept)
   - drops #fragments and trailing slashes, keeps ?query (e.g. thread_id)  */
const norm = raw => {
  let s = String(raw == null ? '' : raw)
    .trim()
    .replace(/^['"`<]+/, '')
    .replace(/['"`>]+$/, '')
    .replace(/\s+/g, '');
  if (!s) return '';
  if (/^(?:[a-z0-9-]+\.)?discord(?:app)?\.com\//i.test(s)) s = 'https://' + s;
  s = s
    .replace(/^http:\/\//i, 'https://')
    .replace(/^https:\/\/(?:ptb\.|canary\.)?discordapp\.com(?=[:/])/i, 'https://discord.com')
    .split('#')[0];
  const q = s.indexOf('?');
  if (q >= 0) return s.slice(0, q).replace(/\/+$/, '') + s.slice(q);
  return s.replace(/\/+$/, '');
};

/* A valid Discord webhook URL (token may contain any non-space, non-slash
   characters, query string allowed). */
const valid = u =>
  /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/[^\s/?#]+(?:\?[^\s]*)?$/i.test(u);

const short = s => {
  const t = String(s == null ? '' : s).trim();
  if (!t) return '(empty)';
  return t.length > 70 ? t.slice(0, 70) + '…' : t;
};
const invalidResult = input => ({
  ok: false,
  status: 0,
  data: {
    message:
      'Not a valid webhook URL → ' + short(input) +
      '  (expected https://discord.com/api/webhooks/<id>/<token>)'
  }
});

/* split a textarea into unique webhook URLs (kept as typed, deduped by the
   normalised form, empties dropped) — dc()/post() normalise them anyway */
const lines = t => {
  const seen = new Set(), out = [];
  String(t == null ? '' : t).split(/\r?\n/).forEach(line => {
    const raw = line.trim();
    if (!raw) return;
    const key = norm(raw);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(raw);
  });
  return out;
};
const clean = o => JSON.parse(JSON.stringify(o, (k, v) => (v === '' || v == null ? undefined : v)));

/* --------------------------------------------------- Discord request core */
async function dc(raw, opts, retries) {
  opts = opts || {};
  retries = retries == null ? 3 : retries;
  const url = norm(raw);
  if (!valid(url)) return invalidResult(raw);
  try {
    const r = await fetch(url, opts);
    if (r.status === 429 && retries > 0) {
      const j = await r.json().catch(() => ({}));
      await sleep((j.retry_after || 1) * 1000 + 150);
      return dc(url, opts, retries - 1);
    }
    const data = r.status === 204 ? {} : await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, data };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      data: { message: 'Network error — check your connection and adblock/privacy extensions, then try again.' }
    };
  }
}

function post(raw, body) {
  const url = norm(raw);
  if (!valid(url)) return Promise.resolve(invalidResult(raw));
  const target = /[?&]wait=/i.test(url) ? url : url + (url.includes('?') ? '&' : '?') + 'wait=true';
  return dc(target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

/* ------------------------------------------------------------ page / nav */
document.querySelectorAll('nav button').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('nav button,section').forEach(e => e.classList.remove('on'));
    b.classList.add('on');
    $(b.dataset.t).classList.add('on');
  };
});

/* Enter submits the single-line URL fields */
[['c-url', 'c-go'], ['s-url', 's-go'], ['e-url', 'e-go']].forEach(pair => {
  $(pair[0]).addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); $(pair[1]).click(); }
  });
});

/* --------------------------------------------------------- batch rendering */
function row(out, url, label, cls, text) {
  const d = document.createElement('div');
  d.className = 'res';
  d.innerHTML = '<span class="tag"></span><code></code><span></span>';
  d.children[0].className = 'tag ' + cls;
  d.children[0].textContent = label;
  d.children[1].textContent = url;
  d.children[2].textContent = text || '';
  out.appendChild(d);
  return d;
}
function setRow(d, label, cls, text) {
  d.children[0].className = 'tag ' + cls;
  d.children[0].textContent = label;
  d.children[2].textContent = text || '';
}
async function batch(opts) {
  const urls = opts.urls, out = opts.out, st = opts.st, fn = opts.fn;
  const delay = opts.delay || 0, verb = opts.verb || ['OK', 'Failed'];
  if (!urls.length) return toast('Add at least one webhook URL');
  out.hidden = false;
  out.innerHTML = '';
  let ok = 0, bad = 0;
  const rows = urls.map(u => row(out, u, 'Waiting', 'wait'));
  for (let i = 0; i < urls.length; i++) {
    const r = await fn(urls[i]);
    if (r.ok) { ok++; setRow(rows[i], verb[0], 'ok'); }
    else { bad++; setRow(rows[i], verb[1], 'bad', r.data.message || 'HTTP ' + r.status); }
    st.textContent = (i + 1) + ' of ' + urls.length + ' done — ' + ok + ' succeeded, ' + bad + ' failed';
    if (delay && i < urls.length - 1) await sleep(delay);
  }
}

/* ------------------------------------------------------------ check webhook */
const AVATAR_PLACEHOLDER =
  'data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><rect width="56" height="56" rx="28" fill="#444"/></svg>');

$('c-go').onclick = async () => {
  const raw = $('c-url').value, o = $('c-out');
  o.innerHTML = '';
  const u = norm(raw);
  if (!u) return toast('Paste a webhook URL first');

  const btn = $('c-go');
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    const r = await dc(raw);
    const card = document.createElement('div');
    card.className = 'card';

    if (!r.ok) {
      const tag = document.createElement('span');
      tag.className = 'tag bad';
      tag.textContent = 'Invalid';
      const msg = document.createElement('span');
      msg.textContent = r.data.message || 'HTTP ' + r.status;
      card.append(tag, msg);
      o.appendChild(card);
      return;
    }

    const d = r.data;
    const img = document.createElement('img');
    img.alt = '';
    img.src = d.avatar && d.id
      ? 'https://cdn.discordapp.com/avatars/' + d.id + '/' + d.avatar + '.png?size=64'
      : AVATAR_PLACEHOLDER;
    const dl = document.createElement('dl');
    [['Status', 'Valid'], ['Name', d.name], ['Channel ID', d.channel_id],
     ['Server ID', d.guild_id], ['Webhook ID', d.id]].forEach(pair => {
      const a = document.createElement('dt'), b = document.createElement('dd');
      a.textContent = pair[0] + ':';
      b.textContent = pair[1] || '—';
      dl.append(a, b, document.createElement('br'));
    });
    card.append(img, dl);
    o.appendChild(card);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check';
  }
};

/* ------------------------------------------------------------ send message */
$('s-go').onclick = async () => {
  const url = norm($('s-url').value);
  if (!valid(url)) return toast('Enter a valid webhook URL first');
  const body = clean({ content: $('s-msg').value, username: $('s-user').value, avatar_url: $('s-av').value });
  if (!body.content) return toast('Write a message first');

  const st = $('s-st'), btn = $('s-go');
  st.textContent = 'Sending…';
  btn.disabled = true;
  try {
    const r = await post($('s-url').value, body);
    st.textContent = r.ok ? 'Message sent' : 'Failed: ' + (r.data.message || 'HTTP ' + r.status);
  } finally {
    btn.disabled = false;
  }
};

/* ------------------------------------------------------------ embed editor */
const fields = [];

function renderFields() {
  const box = $('e-fields');
  box.innerHTML = '';
  fields.forEach((f, i) => {
    const d = document.createElement('div');
    d.className = 'fld';
    d.innerHTML =
      '<input placeholder="Name" aria-label="Field name">' +
      '<input placeholder="Value" aria-label="Field value">' +
      '<label><input type="checkbox"> Inline</label>' +
      '<button class="btn ghost" style="padding:6px 10px" type="button">Remove</button>';
    const n = d.children[0], v = d.children[1], l = d.children[2], x = d.children[3];
    n.value = f.name;
    v.value = f.value;
    l.firstChild.checked = f.inline;
    n.oninput = () => { f.name = n.value; preview(); };
    v.oninput = () => { f.value = v.value; preview(); };
    l.firstChild.onchange = () => { f.inline = l.firstChild.checked; preview(); };
    x.onclick = () => { fields.splice(i, 1); renderFields(); preview(); };
    box.appendChild(d);
  });
}

$('e-addf').onclick = () => {
  if (fields.length >= 25) return toast('Discord allows a maximum of 25 fields');
  fields.push({ name: '', value: '', inline: true });
  renderFields();
  preview();
};

function embedObj() {
  const g = id => $(id).value.trim();
  const e = {
    title: g('e-title'),
    url: g('e-link'),
    description: $('e-desc').value,
    color: parseInt($('e-color').value.slice(1), 16),
    author: g('e-an') ? { name: g('e-an'), icon_url: g('e-ai') } : undefined,
    image: g('e-img') ? { url: g('e-img') } : undefined,
    thumbnail: g('e-th') ? { url: g('e-th') } : undefined,
    footer: g('e-ft') ? { text: g('e-ft'), icon_url: g('e-fi') } : undefined,
    fields: fields.filter(f => f.name && f.value),
    timestamp: $('e-ts').value ? new Date().toISOString() : undefined
  };
  if (!e.fields.length) delete e.fields;
  return clean(e);
}

function payload() {
  return clean({
    content: $('e-content').value,
    username: $('e-user').value,
    avatar_url: $('e-av').value,
    embeds: [embedObj()]
  });
}

/* fill the whole editor from a saved payload (the reverse of payload()) */
function applyPayload(pl) {
  pl = pl || {};
  const e = (pl.embeds && pl.embeds[0]) || {};
  $('e-content').value = pl.content || '';
  /* webhook identity fields are only touched when the sample carries them */
  if ('username' in pl) $('e-user').value = pl.username || '';
  if ('avatar_url' in pl) $('e-av').value = pl.avatar_url || '';
  $('e-title').value = e.title || '';
  $('e-link').value = e.url || '';
  $('e-desc').value = e.description || '';
  $('e-color').value = typeof e.color === 'number' && isFinite(e.color)
    ? '#' + Math.max(0, Math.min(0xffffff, e.color)).toString(16).padStart(6, '0')
    : '#5865f2';
  $('e-an').value = (e.author && e.author.name) || '';
  $('e-ai').value = (e.author && e.author.icon_url) || '';
  $('e-img').value = (e.image && e.image.url) || '';
  $('e-th').value = (e.thumbnail && e.thumbnail.url) || '';
  $('e-ft').value = (e.footer && e.footer.text) || '';
  $('e-fi').value = (e.footer && e.footer.icon_url) || '';
  $('e-ts').value = e.timestamp ? '1' : '';
  fields.length = 0;
  (e.fields || []).forEach(f => fields.push({ name: f.name || '', value: f.value || '', inline: !!f.inline }));
  renderFields();
  preview();
}

function preview() {
  $('p-name').textContent = $('e-user').value || 'Webhook';
  $('p-av').src = $('e-av').value ||
    'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#5865f2"/></svg>');
  $('p-content').textContent = $('e-content').value;

  const e = embedObj(), p = $('p-emb');
  const mk = (t, c, x) => {
    const n = document.createElement(t);
    if (c) n.className = c;
    if (x) n.textContent = x;
    return n;
  };
  p.innerHTML = '';
  p.style.borderLeftColor = $('e-color').value;

  if (e.author) {
    const a = mk('div', 'a');
    if (e.author.icon_url) { const i = mk('img'); i.src = e.author.icon_url; i.alt = ''; a.append(i); }
    a.append(e.author.name);
    p.append(a);
  }
  if (e.title) p.append(mk('div', 't', e.title));
  if (e.description) p.append(mk('div', 'd', e.description));
  if (e.fields) {
    const f = mk('div', 'f');
    e.fields.forEach(x => {
      const d = mk('div', x.inline ? '' : 'full');
      d.append(mk('b', '', x.name), mk('span', '', x.value));
      f.append(d);
    });
    p.append(f);
  }
  if (e.image) { const i = mk('img', 'im'); i.src = e.image.url; i.alt = ''; p.append(i); }
  if (e.thumbnail) { const i = mk('img', 'th'); i.src = e.thumbnail.url; i.alt = ''; p.append(i); }
  if (e.footer || e.timestamp) {
    const f = mk('div', 'ft');
    if (e.footer && e.footer.icon_url) { const i = mk('img'); i.src = e.footer.icon_url; i.alt = ''; f.append(i); }
    f.append([e.footer && e.footer.text, e.timestamp ? new Date(e.timestamp).toLocaleString() : '']
      .filter(Boolean).join(' • '));
    p.append(f);
  }
  p.style.display = p.children.length ? 'grid' : 'none';
}

document.querySelectorAll('#embed input,#embed textarea,#embed select').forEach(i =>
  i.addEventListener('input', () => { if (i.id !== 'e-imp') preview(); })
);

$('e-go').onclick = async () => {
  const url = norm($('e-url').value);
  if (!valid(url)) return toast('Enter a valid webhook URL first');
  const st = $('e-st'), btn = $('e-go');
  st.textContent = 'Sending…';
  btn.disabled = true;
  try {
    const r = await post($('e-url').value, payload());
    st.textContent = r.ok ? 'Embed sent' : 'Failed: ' + (r.data.message || 'HTTP ' + r.status);
  } finally {
    btn.disabled = false;
  }
};

$('e-copy').onclick = () => {
  const txt = JSON.stringify(payload(), null, 2);
  copyText(txt).then(ok => toast(ok ? 'JSON copied' : 'Copy blocked by the browser'));
};

/* --------------------------------------------------- embed samples (local) */
const SAMPLES_KEY = 'rwebhook.samples.v1';

const DEFAULT_SAMPLES = {
  'Welcome': {
    content: 'Welcome to the server — glad you made it!',
    username: '', avatar_url: '',
    embeds: [{
      title: 'Welcome 👋',
      description: 'Thanks for joining. Take a look at the rules and make yourself at home.',
      color: 2336090,
      fields: [
        { name: 'Rules', value: 'Be respectful, no spam.', inline: true },
        { name: 'Need help?', value: 'Ask a moderator.', inline: true }
      ],
      footer: { text: 'RwebHook sample' }
    }]
  },
  'Announcement': {
    content: '📢 **Heads up**',
    username: '', avatar_url: '',
    embeds: [{
      title: 'Server announcement',
      description: 'Write the important details here.\nSupports **markdown**, `code` and [links](https://discord.com).',
      color: 5814783,
      fields: [
        { name: 'When', value: 'Saturday, 20:00', inline: true },
        { name: 'Where', value: '#general', inline: true }
      ],
      footer: { text: 'RwebHook sample' }
    }]
  },
  'Error alert': {
    content: '',
    username: '', avatar_url: '',
    embeds: [{
      title: '⚠️ Something went wrong',
      description: 'The action could not be completed.\nPlease try again or contact support.',
      color: 15921123,
      author: { name: 'System' },
      fields: [{ name: 'Error code', value: 'E-500', inline: true }],
      footer: { text: 'RwebHook sample' }
    }]
  }
};

let samples = {};
let storageOK = (() => {
  try { localStorage.setItem('rwebhook.probe', '1'); localStorage.removeItem('rwebhook.probe'); return true; }
  catch (e) { return false; }
})();

function persistSamples() {
  if (!storageOK) return false;
  try { localStorage.setItem(SAMPLES_KEY, JSON.stringify(samples)); return true; }
  catch (e) { storageOK = false; return false; }
}

function initSamples() {
  if (storageOK) {
    try {
      const raw = localStorage.getItem(SAMPLES_KEY);
      if (raw == null) { samples = clone(DEFAULT_SAMPLES); persistSamples(); return; }
      const v = JSON.parse(raw);
      samples = v && typeof v === 'object' && !Array.isArray(v) ? v : clone(DEFAULT_SAMPLES);
      return;
    } catch (e) { /* fall through to memory-only */ }
  }
  samples = clone(DEFAULT_SAMPLES);
}

function refreshSamples(selectName) {
  const sel = $('e-samples');
  const keep = selectName != null ? selectName : sel.value;
  const names = Object.keys(samples).sort((a, b) => a.localeCompare(b));
  sel.innerHTML = '';
  const none = document.createElement('option');
  none.value = '';
  none.textContent = names.length ? '— select a sample (' + names.length + ') —' : '— no samples saved yet —';
  sel.appendChild(none);
  names.forEach(n => {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = n;
    sel.appendChild(o);
  });
  sel.value = names.indexOf(keep) > -1 ? keep : '';
  if (!storageOK) sel.title = 'Browser storage unavailable — samples only last for this session.';
}

$('e-samples').addEventListener('change', () => {
  const n = $('e-samples').value;
  if (n) $('e-sname').value = n;
});

$('e-save').onclick = () => {
  const name = ($('e-sname').value || $('e-samples').value || '').trim();
  if (!name) return toast('Give the sample a name first');
  const pl = payload();
  const emb = (pl.embeds && pl.embeds[0]) || {};
  if (!pl.content && !Object.keys(emb).length) return toast('Nothing to save — fill in the embed first');
  const exists = Object.prototype.hasOwnProperty.call(samples, name);
  if (exists && !confirm('Overwrite sample "' + name + '"?')) return;
  samples[name] = pl;
  const stored = persistSamples();
  refreshSamples(name);
  $('e-sname').value = name;
  toast(stored ? 'Sample "' + name + '" saved in this browser' : 'Sample kept for this session only (storage blocked)');
};

$('e-load').onclick = () => {
  const name = $('e-samples').value;
  if (!name) return toast('Pick a sample first');
  if (!samples[name]) return toast('Sample not found');
  applyPayload(samples[name]);
  $('e-sname').value = name;
  toast('Loaded "' + name + '"');
};

$('e-dels').onclick = () => {
  const name = $('e-samples').value;
  if (!name) return toast('Pick a sample first');
  if (!confirm('Delete sample "' + name + '"?')) return;
  delete samples[name];
  persistSamples();
  refreshSamples('');
  $('e-sname').value = '';
  toast('Sample deleted');
};

$('e-exp').onclick = () => {
  const names = Object.keys(samples);
  if (!names.length) return toast('No samples to export');
  try {
    const blob = new Blob([JSON.stringify(samples, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rwebhook-samples.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(names.length + ' sample(s) exported');
  } catch (e) {
    copyText(JSON.stringify(samples, null, 2)).then(ok => toast(ok ? 'Samples JSON copied' : 'Export failed'));
  }
};

$('e-imp').addEventListener('change', async ev => {
  const input = ev.target;
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    const incoming = {};
    const add = (n, p) => { if (p && typeof p === 'object' && (p.embeds || p.content)) incoming[String(n)] = p; };
    if (json && typeof json === 'object') {
      if (json.samples && typeof json.samples === 'object') Object.entries(json.samples).forEach(p => add(p[0], p[1]));
      else if (json.embeds || json.content) add(($('e-sname').value || '').trim() || 'Imported sample', json);
      else Object.entries(json).forEach(p => add(p[0], p[1]));
    }
    const keys = Object.keys(incoming);
    if (!keys.length) return toast('No embed payload found in that file');
    let added = 0, skipped = 0;
    keys.forEach(k => {
      if (Object.prototype.hasOwnProperty.call(samples, k) && !confirm('Overwrite sample "' + k + '"?')) { skipped++; return; }
      samples[k] = incoming[k];
      added++;
    });
    persistSamples();
    refreshSamples(keys[0]);
    $('e-sname').value = keys[0];
    toast(added + ' sample(s) imported' + (skipped ? ', ' + skipped + ' skipped' : ''));
  } catch (e) {
    toast('Could not read that file — expected valid JSON');
  } finally {
    input.value = '';
  }
});

/* ---------------------------------------------------------------- bulk check */
let goodUrls = [];
$('bc-go').onclick = async () => {
  goodUrls = [];
  await batch({
    urls: lines($('bc-urls').value), out: $('bc-out'), st: $('bc-st'),
    verb: ['Valid', 'Invalid'], delay: 250,
    fn: async u => { const r = await dc(u); if (r.ok) goodUrls.push(u); return r; }
  });
};
$('bc-copy').onclick = () => {
  if (!goodUrls.length) return toast('No valid URLs yet');
  copyText(goodUrls.join('\n')).then(ok => toast(ok ? goodUrls.length + ' valid URLs copied' : 'Copy blocked by the browser'));
};

/* ----------------------------------------------------------------- bulk send */
$('bs-go').onclick = async () => {
  const body = clean({ content: $('bs-msg').value, username: $('bs-user').value });
  if ($('bs-emb').checked) body.embeds = [embedObj()];
  if (!body.content && !body.embeds) return toast('Add a message or include the embed');
  await batch({
    urls: lines($('bs-urls').value), out: $('bs-out'), st: $('bs-st'),
    verb: ['Sent', 'Failed'], delay: +$('bs-delay').value || 0,
    fn: u => post(u, body)
  });
};

/* ------------------------------------------------------------------- delete */
$('d-go').onclick = async () => {
  const urls = lines($('d-urls').value);
  if (!urls.length) return toast('Add at least one webhook URL');
  if (!confirm('Permanently delete ' + urls.length + ' webhook(s)? This cannot be undone.')) return;
  await batch({ urls: urls, out: $('d-out'), st: $('d-st'), verb: ['Deleted', 'Failed'], delay: 400, fn: u => dc(u, { method: 'DELETE' }) });
};

/* ---------------------------------------------------------------------- init */
initSamples();
refreshSamples();
renderFields();
preview();
