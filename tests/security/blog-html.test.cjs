const test = require('node:test');
const assert = require('node:assert/strict');
const { createLoader } = require('./loader.cjs');

const { sanitizeBlogHtml, blogHtmlHasText, safeBlogHref } = createLoader()('@/lib/blog/html');

test('blog html keeps the formatting an editor produces and drops scripts', () => {
  const html = sanitizeBlogHtml('<h2>Heading</h2><p>A <b>bold</b> and <i>italic</i> line.</p><ul><li>One</li><li>Two</li></ul><script>alert(1)</script><a href="javascript:alert(1)">bad</a><a href="https://example.com/guide">good</a>');
  assert.match(html, /<h2>Heading<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<ul><li>One<\/li><li>Two<\/li><\/ul>/);
  assert.doesNotMatch(html, /script|javascript|alert/);
  assert.match(html, /<a href="https:\/\/example\.com\/guide">good<\/a>/);
  assert.match(html, /bad/);
  assert.equal(blogHtmlHasText(html), true);
  assert.equal(blogHtmlHasText('<p><br></p>'), false);
  assert.equal(sanitizeBlogHtml('<h2>test&amp;nbsp;</h2>'), '<h2>test\u00a0</h2>');
  assert.equal(sanitizeBlogHtml(sanitizeBlogHtml('<p>A&nbsp;B &amp; C</p>')), '<p>A\u00a0B &amp; C</p>');
  assert.match(sanitizeBlogHtml('<blockquote>quote</blockquote>'), /<blockquote>quote<\/blockquote>/);
  assert.equal(safeBlogHref(' javascript:alert(1)'), null);
  assert.equal(safeBlogHref('/blog'), '/blog');
});
