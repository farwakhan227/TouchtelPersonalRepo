"use client";

import { safeBlogHref } from "@/lib/blog/html";
import { Bold, Italic, Link2, List, ListOrdered, Redo2, Underline, Undo2 } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState, type RefObject } from "react";

const BLOCKS = [
  { value: "p", label: "Normal text" },
  { value: "h2", label: "Heading" },
  { value: "h3", label: "Subheading" },
  { value: "blockquote", label: "Quote" },
] as const;

const EditorSurface = memo(function EditorSurface({
  html,
  editorRef,
}: {
  html: string;
  editorRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={editorRef}
      className={html ? "blog-editor-surface" : "blog-editor-surface is-empty"}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label="Article body"
      data-placeholder="Start writing the article here."
      spellCheck
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

export function BlogBodyEditor({ initialHtml }: { initialHtml: string }) {
  const editorRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const savedRange = useRef<Range | null>(null);
  const [message, setMessage] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [block, setBlock] = useState("p");
  const [marks, setMarks] = useState({ bold: false, italic: false, underline: false });

  const sync = useCallback(() => {
    const editor = editorRef.current;
    if (fieldRef.current && editor) fieldRef.current.value = editor.innerHTML;
    const text = editor?.textContent?.replace(/\u00a0/g, " ").trim() ?? "";
    editor?.classList.toggle("is-empty", text.length === 0);
  }, []);

  const refreshMarks = useCallback(() => {
    const editor = editorRef.current;
    const active = document.activeElement;
    if (!editor || (active !== editor && !editor.contains(active))) return;
    const current = String(document.queryCommandValue("formatBlock") || "p").replace(/[<>]/g, "").toLowerCase();
    setBlock(BLOCKS.some((item) => item.value === current) ? current : "p");
    setMarks({
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
    });
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    const form = editor?.closest("form");
    if (!form || !editor) return;
    const onSubmit = () => sync();
    const onInput = () => sync();
    form.addEventListener("submit", onSubmit);
    editor.addEventListener("input", onInput);
    editor.addEventListener("blur", onInput);
    document.addEventListener("selectionchange", refreshMarks);
    sync();
    return () => {
      form.removeEventListener("submit", onSubmit);
      editor.removeEventListener("input", onInput);
      editor.removeEventListener("blur", onInput);
      document.removeEventListener("selectionchange", refreshMarks);
    };
  }, [refreshMarks, sync]);

  function rememberSelection() {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || selection.rangeCount === 0 || !editor?.contains(selection.anchorNode)) return;
    savedRange.current = selection.getRangeAt(0).cloneRange();
  }

  function apply(command: string, value?: string) {
    const editor = editorRef.current;
    editor?.focus();
    const selection = window.getSelection();
    if (savedRange.current && selection && editor?.contains(savedRange.current.commonAncestorContainer)) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
    document.execCommand(command, false, value);
    savedRange.current = null;
    sync();
    refreshMarks();
  }

  function applyLink() {
    const href = safeBlogHref(linkValue);
    if (!href) {
      setMessage("Use a full http or https link, a mailto link, or a path that starts with /.");
      return;
    }
    setMessage("");
    setLinkOpen(false);
    setLinkValue("");
    apply("createLink", href);
  }

  function openLink() {
    const selection = window.getSelection();
    const selected = selection && editorRef.current?.contains(selection.anchorNode) ? selection.toString().trim() : "";
    if (!selected) {
      setMessage("Select the words you want to link, then click Link.");
      return;
    }
    setMessage("");
    setLinkOpen(true);
  }

  return (
    <div className="blog-editor">
      <span className="blog-editor-label">Article</span>
      <p className="admin-help">Write in the box. Select words first, then use a button. The article page shows the same formatting.</p>
      <div className="blog-editor-toolbar" role="toolbar" aria-label="Article formatting">
        <label className="blog-editor-style">
          Style
          <select
            aria-label="Text style"
            value={block}
            onMouseDown={rememberSelection}
            onChange={(event) => apply("formatBlock", `<${event.target.value}>`)}
          >
            {BLOCKS.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </label>
        <button type="button" aria-pressed={marks.bold} className={marks.bold ? "is-active" : undefined} title="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("bold")}>
          <Bold size={16} aria-hidden="true" /> Bold
        </button>
        <button type="button" aria-pressed={marks.italic} className={marks.italic ? "is-active" : undefined} title="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("italic")}>
          <Italic size={16} aria-hidden="true" /> Italic
        </button>
        <button type="button" aria-pressed={marks.underline} className={marks.underline ? "is-active" : undefined} title="Underline" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("underline")}>
          <Underline size={16} aria-hidden="true" /> Underline
        </button>
        <button type="button" title="Bulleted list" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("insertUnorderedList")}>
          <List size={16} aria-hidden="true" /> Bullets
        </button>
        <button type="button" title="Numbered list" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("insertOrderedList")}>
          <ListOrdered size={16} aria-hidden="true" /> Numbers
        </button>
        <button type="button" title="Turn the selected words into a link" onMouseDown={(event) => event.preventDefault()} onClick={openLink}>
          <Link2 size={16} aria-hidden="true" /> Link
        </button>
        <button type="button" title="Undo" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("undo")}>
          <Undo2 size={16} aria-hidden="true" /> Undo
        </button>
        <button type="button" title="Redo" onMouseDown={(event) => event.preventDefault()} onClick={() => apply("redo")}>
          <Redo2 size={16} aria-hidden="true" /> Redo
        </button>
      </div>
      {linkOpen ? (
        <div className="blog-editor-link">
          <label>
            Link address
            <input
              value={linkValue}
              onChange={(event) => setLinkValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyLink();
                }
              }}
              placeholder="https://example.com or /contact-us"
            />
          </label>
          <button type="button" className="admin-primary" onClick={applyLink}>Add link</button>
          <button type="button" onClick={() => setLinkOpen(false)}>Cancel</button>
        </div>
      ) : null}
      <EditorSurface html={initialHtml} editorRef={editorRef} />
      <textarea ref={fieldRef} name="body" defaultValue={initialHtml} hidden />
      {message ? <p className="admin-notice admin-notice-error" role="alert">{message}</p> : null}
    </div>
  );
}
