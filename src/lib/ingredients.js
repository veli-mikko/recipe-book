import { newId } from './id.js';

const UNITS = [
  'g', 'kg', 'mg', 'ml', 'cl', 'dl', 'l', 'tl', 'rkl', 'mm', 'kpl', 'pkt', 'prk', 'ps', 'pss', 'tlk', 'rs', 'nippu',
  'ripaus', 'hyppysellinen', 'tsp', 'tbsp', 'tsk', 'msk', 'cup', 'cups', 'oz', 'lb', 'lbs', 'pinch', 'clove', 'cloves',
  'teaspoon', 'teaspoons', 'tablespoon', 'tablespoons', 'can', 'cans', 'package', 'packages', 'slice', 'slices',
];
const NUM = '(?:\\d+(?:[.,]\\d+)?(?:\\s+\\d+\\s*\\/\\s*\\d+|\\s*\\/\\s*\\d+)?|[½¼¾⅓⅔⅛])(?:\\s*[½¼¾⅓⅔⅛])?';
const AMOUNT_RE = new RegExp(
  `^((?:n\\.?\\s*|ca\\.?\\s*|about\\s+|noin\\s+)?${NUM}(?:\\s*[-–]\\s*${NUM})?(?:\\s*(?:${UNITS.join('|')})\\.?(?=\\s|$))?)\\s+(.+)$`,
  'i',
);

/** "2 dl maitoa (tai kauramaitoa)" → { amount: "2 dl", name: "maitoa", note: "tai kauramaitoa" } */
export function parseIngredientLine(line) {
  let text = line.replace(/^[\s•*\-–·▢□]+/, '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  let note = '';
  const paren = text.match(/^(.*\S)\s*\(([^()]+)\)\s*$/);
  if (paren && /^(tai|or)\b/i.test(paren[2].trim())) {
    text = paren[1];
    note = paren[2].trim();
  }
  const m = text.match(AMOUNT_RE);
  return { id: newId(), amount: m ? m[1].trim() : '', name: m ? m[2].trim() : text, note };
}

export function parseIngredientLines(text) {
  return text.split('\n').map(parseIngredientLine).filter(Boolean);
}

export function ingredientToText(i) {
  return [i.amount, i.name].filter(Boolean).join(' ');
}
