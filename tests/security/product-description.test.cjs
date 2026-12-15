const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createLoader} = require('./loader.cjs');
const {sanitizeDescription: clean} = createLoader()('@/lib/catalog/description');
test('description preserves whitespace and approved formatting and spacing', () => {
  const html = '<div data-line-spacing="2" data-paragraph-spacing="20"><p> A  B\nC</p><strong>Bold <u>underline</u></strong><mark>highlight</mark><br></div>';
  assert.equal(clean(html), html);
  assert.equal(clean(clean(html)), html);
  assert.equal(clean(' A  B\n\nC'), ' A  B\n\nC');
});
test('description removes executable markup, attributes and arbitrary spacing', () => {
  const result = clean('<p onclick="alert(1)" style="color:red">Text<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">link</a><mark onmouseover="x">yes</mark></p><div data-line-spacing="999" data-paragraph-spacing="20" style="background:url(x)">end</div>');
  assert.equal(result, '<p>Textlink<mark>yes</mark></p><div data-paragraph-spacing="20">end</div>');
  assert.equal(clean('<p>&lt;img src=x onerror=alert(1)&gt;</p>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  assert.equal(clean(clean('A & B < 3')), clean('A & B < 3'));
});

test('description preserves nested lists and inline formatting while stripping unsafe list attributes', () => {
  const html = '<ul><li><strong>First</strong><ol><li><u>Nested</u></li></ol></li><li><mark>Second</mark></li></ul>';
  assert.equal(clean(html), html);
  assert.equal(clean(clean(html)), html);
  assert.equal(clean('<ol onclick="alert(1)" style="color:red"><li value="4" onmouseover="x">Safe<script>alert(1)</script><img src=x onerror=alert(1)></li></ol>'), '<ol><li>Safe</li></ol>');
  assert.equal(clean('<ul><li>Unclosed'), '<ul><li>Unclosed</li></ul>');
});
