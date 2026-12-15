'use client';
import {useRef, useState} from 'react';
import {sanitizeDescription, lineSpacings, paragraphSpacings} from '@/lib/catalog/description';
export function ProductDescriptionEditor({initialValue}: {initialValue: string}) {
  const [initialHtml] = useState(() => sanitizeDescription(initialValue));
  const [line, setLine] = useState(() => /data-line-spacing="([0-9.]+)"/.exec(initialHtml)?.[1] ?? '1.85');
  const [paragraph, setParagraph] = useState(() => /data-paragraph-spacing="([0-9.]+)"/.exec(initialHtml)?.[1] ?? '12');
  const editor = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  function sync(nextLine = line, nextParagraph = paragraph) {
    if (field.current && editor.current) field.current.value = sanitizeDescription('<div data-line-spacing="' + nextLine + '" data-paragraph-spacing="' + nextParagraph + '">' + editor.current.innerHTML + '</div>');
  }
  function format(tag: string) {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !editor.current?.contains(selection.anchorNode) || !editor.current.contains(selection.focusNode)) return;
    const range = selection.getRangeAt(0);
    if (range.collapsed) return;
    const wrapper = document.createElement(tag);
    wrapper.append(range.extractContents()); range.insertNode(wrapper);
    range.selectNodeContents(wrapper); selection.removeAllRanges(); selection.addRange(range); sync();
  }
  function formatList(command: 'insertUnorderedList' | 'insertOrderedList') {
    const selection = window.getSelection();
    if (!selection?.rangeCount || !editor.current?.contains(selection.anchorNode) || !editor.current.contains(selection.focusNode)) return;
    document.execCommand(command, false);
    sync();
  }
  return <div className="admin-wide blog-editor">
    <span className="blog-editor-label" id="description-label">Full description</span>
    <div className="blog-editor-toolbar" role="group" aria-label="Description formatting">
      {['Bold', 'Underline', 'Highlight'].map((label, index) => <button key={label} type="button" onMouseDown={event => event.preventDefault()} onClick={() => format(['strong', 'u', 'mark'][index])}>{label}</button>)}
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => formatList('insertUnorderedList')}>Bulleted list</button>
      <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => formatList('insertOrderedList')}>Numbered list</button>
      <label>Line spacing<select value={line} onChange={event => {setLine(event.target.value); sync(event.target.value, paragraph);}}>{lineSpacings.map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Paragraph spacing<select value={paragraph} onChange={event => {setParagraph(event.target.value); sync(line, event.target.value);}}>{paragraphSpacings.map(value => <option key={value} value={value}>{value} px</option>)}</select></label>
    </div>
    <div className="product-description" data-line-spacing={line} data-paragraph-spacing={paragraph}>
      <div ref={editor} className="blog-editor-surface" contentEditable suppressContentEditableWarning role="textbox" aria-labelledby="description-label" aria-multiline="true" onInput={() => sync()} onBlur={() => sync()}
        onDrop={event => event.preventDefault()}
        onPaste={event => {event.preventDefault(); document.execCommand('insertText', false, event.clipboardData.getData('text/plain')); sync();}}
        dangerouslySetInnerHTML={{__html: initialHtml.replace(/^<div data-line-spacing="[0-9.]+" data-paragraph-spacing="[0-9.]+">([\s\S]*)<\/div>$/, '$1')}} />
    </div>
    <textarea name="description" ref={field} defaultValue={initialHtml} hidden />
    <small>Select text to format. Enter starts a paragraph; Shift+Enter adds a line break.</small>
  </div>;
}
