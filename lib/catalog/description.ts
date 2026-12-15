const TAGS = new Set(['p', 'div', 'br', 'strong', 'b', 'u', 'mark', 'ul', 'ol', 'li']);
export const lineSpacings = ['1', '1.5', '1.85', '2'];
export const paragraphSpacings = ['0', '8', '12', '20', '28'];
function escape(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function text(value: string) {
  // Decode only text entities; escape again before inserting into HTML.
  return escape(value.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, entity: string) =>
    ({amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', '#39': "'"}[entity] ?? '')));
}
export function sanitizeDescription(input: string) {
  const source = input.replace(/\0/g, '').slice(0, 5000);
  if (!/<\/?(?:p|div|br|strong|b|u|mark|ul|ol|li)\b/i.test(source)) return text(source);
  const cleaned = source.replace(/<\s*(script|style|iframe|object|embed|svg|math)\b[^>]*>[\s\S]*?(?:<\s*\/\s*\1\s*>|$)/gi, '');
  const stack: string[] = [];
  let result = '', offset = 0;
  for (const match of cleaned.matchAll(/<[^>]*>/g)) {
    result += text(cleaned.slice(offset, match.index));
    offset = match.index! + match[0].length;
    const tag = /^<\s*(\/?)\s*([a-z0-9]+)\b/i.exec(match[0]);
    if (!tag || !TAGS.has(tag[2].toLowerCase())) continue;
    const name = tag[2].toLowerCase() === 'b' ? 'strong' : tag[2].toLowerCase();
    if (tag[1]) {
      const index = stack.lastIndexOf(name);
      if (index >= 0) while (stack.length > index) result += '</' + stack.pop() + '>';
    } else if (name === 'br') result += '<br>';
    else {
      let attrs = '';
      if (name === 'div') {
        for (const [key, values] of [['data-line-spacing', lineSpacings], ['data-paragraph-spacing', paragraphSpacings]] as const) {
          const value = new RegExp(key + '="([0-9.]+)"').exec(match[0])?.[1];
          if (value && values.includes(value)) attrs += ' ' + key + '="' + value + '"';
        }
      }
      result += '<' + name + attrs + '>'; stack.push(name);
    }
  }
  result += text(cleaned.slice(offset));
  while (stack.length) result += '</' + stack.pop() + '>';
  return result;
}
