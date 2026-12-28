const SVG = 'http://www.w3.org/2000/svg';
const parts = {};
let ids = 0;

const look = path => {
  const keys = path.trim().split('.');
  return scope => {
    let v = scope;
    for (const k of keys) { if (v == null) return undefined; v = v[k]; }
    return v;
  };
};

function value(text) {
  const bits = text.split(/\{\{(.*?)\}\}/);
  if (bits.length === 1) return () => text;
  if (bits.length === 3 && !bits[0] && !bits[2]) return look(bits[1]);
  const get = bits.map((b, i) => (i % 2 ? look(b) : () => b));
  return scope => get.map(g => g(scope) ?? '').join('');
}

function compile(nodes) {
  const out = [];
  for (const n of nodes) {
    const id = ++ids;
    if (n.nodeType === 3) {
      if (!n.data.trim() && n.data.includes('\n')) continue;
      out.push({ id, text: value(n.data) });
    } else if (n.nodeType === 1) {
      const attrs = [...n.attributes], tag = n.localName;
      if (tag === 'template') {
        const kids = compile(n.content.childNodes), cond = n.getAttribute('if'), each = n.getAttribute('each');
        out.push(each ? { id, each: look(each), as: n.getAttribute('as'), kids } : { id, cond: look(cond), kids });
      } else if (tag.startsWith('x-')) {
        out.push({ id, part: tag.slice(2), attrs: attrs.map(a => [a.name, value(a.value)]) });
      } else {
        out.push({ id, tag, svg: n.namespaceURI === SVG, attrs: attrs.map(a => [a.name, value(a.value)]), kids: compile(n.childNodes) });
      }
    }
  }
  return out;
}

function build(nodes, scope, path, out = []) {
  for (const n of nodes) {
    const key = path + n.id;
    if (n.text) out.push({ key, text: String(n.text(scope) ?? '') });
    else if (n.cond) { if (n.cond(scope)) build(n.kids, scope, path, out); }
    else if (n.each) (n.each(scope) || []).forEach((item, i) => {
      const inner = Object.create(scope);
      inner[n.as] = item;
      build(n.kids, inner, `${key}:${i}/`, out);
    });
    else if (n.part) build(parts[n.part], Object.fromEntries(n.attrs.map(([k, get]) => [k, get(scope)])), key + '>', out);
    else out.push({ key, tag: n.tag, svg: n.svg, attrs: n.attrs.map(([k, get]) => [k, get(scope)]), kids: build(n.kids, scope, path) });
  }
  return out;
}

function listen(el, name, fn) {
  const type = name === '@change' && (el.localName === 'textarea' || (el.localName === 'input' && !['checkbox', 'file'].includes(el.type))) ? 'input' : name.slice(1);
  el._on ??= {};
  if (!(type in el._on)) el.addEventListener(type, e => el._on[type]?.(e));
  el._on[type] = typeof fn === 'function' ? fn : null;
}

function setAttrs(el, now, before) {
  now.forEach(([name, v], i) => {
    if (name[0] === '@') return listen(el, name, v);
    if (name === 'value' && 'value' in el) { v = String(v ?? ''); if (el.value !== v) el.value = v; return; }
    if (name === 'checked') { el.checked = !!v; return; }
    if (before && before[i][1] === v) return;
    if (name === 'disabled') el.disabled = !!v;
    else if (name === 'style') el.style.cssText = v;
    else if (v == null || (v === false && !/^(aria|data)-/.test(name))) el.removeAttribute(name);
    else el.setAttribute(name, v);
  });
}

function create(v) {
  if (v.text !== undefined) return (v.el = document.createTextNode(v.text));
  const el = (v.el = v.svg ? document.createElementNS(SVG, v.tag) : document.createElement(v.tag));
  const type = v.attrs.find(a => a[0] === 'type');
  if (type) el.setAttribute('type', type[1]);
  setAttrs(el, v.attrs);
  for (const k of v.kids) el.append(create(k));
  return el;
}

function patch(parent, before, now) {
  const keys = new Set(now.map(v => v.key)), old = new Map();
  for (const v of before) keys.has(v.key) ? old.set(v.key, v) : v.el.remove();
  let at = parent.firstChild;
  for (const v of now) {
    const was = old.get(v.key);
    if (!was) create(v);
    else {
      v.el = was.el;
      if (v.text !== undefined) { if (v.text !== was.text) v.el.data = v.text; }
      else { patch(v.el, was.kids, v.kids); setAttrs(v.el, v.attrs, was.attrs); }
    }
    if (at === v.el) at = at.nextSibling;
    else parent.insertBefore(v.el, at);
  }
}

export async function loadTemplates(names) {
  const read = async name => {
    const res = await fetch(`pages/${name}.html`);
    if (!res.ok) throw new Error(`The page ${name} is missing.`);
    const t = document.createElement('template');
    t.innerHTML = await res.text();
    return t.content;
  };
  const [shared, ...pages] = await Promise.all(['parts', ...names].map(read));
  for (const t of shared.querySelectorAll('template[part]')) parts[t.getAttribute('part')] = compile(t.content.childNodes);
  return pages.flatMap(p => compile(p.childNodes));
}

export function mount(root, template) {
  let shown = [];
  return data => {
    const next = build(template, data, '');
    patch(root, shown, next);
    shown = next;
  };
}
