// Reads a recipe from a web page address.
// Most recipe sites include machine-readable recipe data (schema.org "Recipe"), which is what we read.
import { parseIngredientLine } from './ingredients.js';

// The address of your own helper server (see proxy/README.md), stored on this device only.
// Free public helper servers were tried first, but by late 2026 none of them worked from a website.
const HELPER_KEY = 'linkHelper';

// The owner's own helper server, built in so link import works on every device without setup.
// It only answers requests from the app's own address (see proxy/worker.js).
export const DEFAULT_HELPER = 'https://recipe-proxy.velimikkoikonen.workers.dev/?url={url}';

/** Turns what the user pasted (e.g. https://recipe-proxy.name.workers.dev) into a template with {url}. */
export function helperTemplate(input) {
  const s = (input ?? '').trim();
  if (!s) return '';
  if (s.includes('{url}')) return s;
  const base = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  return `${base.replace(/[/?]+$/, '')}/?url={url}`;
}

const OLD_PUBLIC = ['corsproxy.io', 'allorigins.win', 'codetabs.com'];

export function getHelper() {
  const saved = localStorage.getItem(HELPER_KEY);
  if (saved !== null) return saved;
  // The first version kept a list of helper servers; carry over the user's own one, if any.
  try {
    const old = JSON.parse(localStorage.getItem('proxies') ?? '[]');
    const own = Array.isArray(old) && old.find((p) => typeof p === 'string' && p.includes('{url}') && !OLD_PUBLIC.some((h) => p.includes(h)));
    if (own) {
      localStorage.setItem(HELPER_KEY, own);
      return own;
    }
  } catch {
    /* nothing to carry over */
  }
  return DEFAULT_HELPER;
}

export function setHelper(input) {
  const tpl = helperTemplate(input);
  // An empty field, or the built-in address itself, means "use the built-in helper".
  if (tpl && tpl !== DEFAULT_HELPER) localStorage.setItem(HELPER_KEY, tpl);
  else localStorage.removeItem(HELPER_KEY);
  localStorage.removeItem('proxies');
  return getHelper();
}

export function getProxies() {
  const h = getHelper();
  return h ? [h] : [];
}

function proxied(template, url) {
  return template.replace('{url}', encodeURIComponent(url));
}

async function fetchWithTimeout(url, ms = 15000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/** Fetches a page (or picture) through the helper server. */
export async function fetchViaProxies(url, asBlob = false) {
  // Without a helper, try the site directly (works only for the few sites that allow it).
  const helpers = getProxies();
  const attempts = helpers.length ? helpers.map((p) => proxied(p, url)) : [url];
  let lastError;
  for (const target of attempts) {
    try {
      const res = await fetchWithTimeout(target);
      if (asBlob) {
        const blob = await res.blob();
        if (blob.type.startsWith('image/')) return blob;
        throw new Error('not an image');
      }
      const text = await res.text();
      if (text.length > 200) return text;
      throw new Error('empty response');
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError ?? new Error('fetch failed');
}

// ---------- parsing ----------

function decodeEntities(s) {
  if (!s) return '';
  const el = document.createElement('textarea');
  el.innerHTML = s;
  return el.value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function isRecipe(node) {
  const t = node?.['@type'];
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'));
}

function findRecipeNode(data) {
  if (!data || typeof data !== 'object') return null;
  if (Array.isArray(data)) {
    for (const d of data) {
      const r = findRecipeNode(d);
      if (r) return r;
    }
    return null;
  }
  if (isRecipe(data)) return data;
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const r = findRecipeNode(data[key]);
    if (r) return r;
  }
  return null;
}

function flattenInstructions(ins) {
  if (!ins) return [];
  if (typeof ins === 'string') {
    return ins.split(/\n|<br\s*\/?>|<\/p>|<\/li>/i).map(decodeEntities).filter(Boolean);
  }
  if (Array.isArray(ins)) return ins.flatMap(flattenInstructions);
  if (ins['@type'] === 'HowToSection') {
    const name = decodeEntities(ins.name);
    const items = flattenInstructions(ins.itemListElement);
    return name ? [`${name}:`, ...items] : items;
  }
  if (ins.itemListElement) return flattenInstructions(ins.itemListElement);
  return [decodeEntities(ins.text ?? ins.name ?? '')].filter(Boolean);
}

function firstImage(img) {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) return firstImage(img[0]);
  return img.url ?? img.contentUrl ?? '';
}

function asText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ');
  if (typeof v === 'object') return asText(v.name ?? v['@value'] ?? '');
  return decodeEntities(String(v));
}

function isoDurationToText(d) {
  const m = typeof d === 'string' && d.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m || (!m[1] && !m[2] && !m[3])) return '';
  const mins = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
  if (!mins) return '';
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60 ? `${mins % 60} min` : ''}`.trim() : `${mins} min`;
}

function splitTags(...vals) {
  const out = [];
  for (const v of vals) {
    const s = asText(v);
    for (const tag of s.split(/[,;]/)) {
      const t = tag.trim().toLowerCase();
      if (t && t.length < 30 && !out.includes(t)) out.push(t);
    }
  }
  return out.slice(0, 8);
}

function absolute(url, base) {
  try {
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

/** Returns { found, recipe fields…, imageUrl } read from a page's HTML. */
export function parseRecipeFromHtml(html, pageUrl) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let node = null;
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      node = findRecipeNode(JSON.parse(script.textContent.trim()));
    } catch {
      node = null;
    }
    if (node) break;
  }

  const meta = (prop) =>
    doc.querySelector(`meta[property="${prop}"], meta[name="${prop}"]`)?.getAttribute('content')?.trim() ?? '';
  const fallbackTitle = meta('og:title') || doc.querySelector('title')?.textContent?.trim() || '';
  const fallbackImage = meta('og:image');

  if (!node) {
    return {
      found: false,
      title: decodeEntities(fallbackTitle),
      description: decodeEntities(meta('og:description') || meta('description')),
      imageUrl: fallbackImage ? absolute(fallbackImage, pageUrl) : '',
      ingredients: [],
      steps: '',
      servings: '',
      time: '',
      tags: [],
    };
  }

  const ingredientLines = [].concat(node.recipeIngredient ?? node.ingredients ?? []).map(asText);
  const yieldText = asText([].concat(node.recipeYield ?? [])[0] ?? '');
  const image = firstImage(node.image) || fallbackImage;
  return {
    found: true,
    title: asText(node.name) || decodeEntities(fallbackTitle),
    description: asText(node.description),
    ingredients: ingredientLines.map(parseIngredientLine).filter(Boolean),
    steps: flattenInstructions(node.recipeInstructions).join('\n'),
    servings: yieldText.match(/\d+(?:\s*[-–]\s*\d+)?/)?.[0] ?? yieldText,
    time: isoDurationToText(node.totalTime) || isoDurationToText(node.cookTime) || '',
    tags: splitTags(node.recipeCategory, node.recipeCuisine, node.keywords),
    imageUrl: image ? absolute(image, pageUrl) : '',
  };
}

export async function importFromUrl(url) {
  const html = await fetchViaProxies(url);
  return parseRecipeFromHtml(html, url);
}
