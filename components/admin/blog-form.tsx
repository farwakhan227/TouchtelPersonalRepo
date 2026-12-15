"use client";

import { BlogBodyEditor } from "@/components/admin/blog-body-editor";
import { sanitizeBlogHtml } from "@/lib/blog/html";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

const DRAFT_KEY = "touchtel-blog-draft";

type BlogFormPost = {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  imageUrl: string | null;
  bodyHtml: string;
  published: boolean;
};

type BlogDraft = {
  scope: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  body: string;
  published: boolean;
  removeImage: boolean;
  hadImage: boolean;
};

function valuesFromPost(post?: BlogFormPost): BlogDraft {
  return {
    scope: post?.id ?? "new",
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    category: post?.category ?? "",
    excerpt: post?.excerpt ?? "",
    body: sanitizeBlogHtml(post?.bodyHtml ?? ""),
    published: post ? post.published : true,
    removeImage: false,
    hadImage: false,
  };
}

function readDraft(scope: string) {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "") as BlogDraft;
    if (!parsed || parsed.scope !== scope || typeof parsed.body !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function BlogForm({ error, post }: { error?: string; post?: BlogFormPost }) {
  const scope = post?.id ?? "new";
  const formRef = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState(() => valuesFromPost(post));
  const [ready, setReady] = useState(!error);
  const [imageWarning, setImageWarning] = useState(false);
  const [chosenImage, setChosenImage] = useState<{ url: string; name: string } | null>(null);
  const addressClash = error === "duplicate-address";
  const addressFromTitle = addressClash && !fields.slug.trim();

  useEffect(() => {
    if (!error) {
      sessionStorage.removeItem(DRAFT_KEY);
      setReady(true);
      return;
    }
    const draft = readDraft(scope);
    if (draft) {
      setFields(draft);
      setImageWarning(draft.hadImage);
    }
    setReady(true);
  }, [error, scope]);

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setChosenImage((current) => {
      if (current?.url.startsWith("blob:")) URL.revokeObjectURL(current.url);
      return file ? { url: URL.createObjectURL(file), name: file.name } : null;
    });
    if (file) setImageWarning(false);
  }

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const rememberDraft = () => {
      const editor = form.querySelector<HTMLElement>(".blog-editor-surface");
      const field = form.querySelector<HTMLTextAreaElement>('textarea[name="body"]');
      if (editor && field) field.value = editor.innerHTML;
      const data = new FormData(form);
      const image = form.querySelector<HTMLInputElement>('input[name="image"]');
      const draft: BlogDraft = {
        scope,
        title: String(data.get("title") ?? ""),
        slug: String(data.get("slug") ?? ""),
        category: String(data.get("category") ?? ""),
        excerpt: String(data.get("excerpt") ?? ""),
        body: String(data.get("body") ?? ""),
        published: data.getAll("published").includes("1"),
        removeImage: data.get("removeImage") === "1",
        hadImage: Boolean(image?.files?.length),
      };
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    };
    form.addEventListener("submit", rememberDraft);
    return () => form.removeEventListener("submit", rememberDraft);
  }, [ready, scope]);

  if (!ready) {
    return <p className="admin-help">Putting your answers back into the form.</p>;
  }

  return (
    <form ref={formRef} className="admin-form" action="/api/admin/blog" method="post" encType="multipart/form-data">
      <input type="hidden" name="_action" value={post ? "update" : "create"} />
      {post ? <input type="hidden" name="id" value={post.id} /> : null}
      <label className={addressFromTitle ? "admin-field-error" : undefined}>
        Title
        <input name="title" required maxLength={200} defaultValue={fields.title} aria-invalid={addressFromTitle || undefined} />
        {addressFromTitle ? <span className="admin-help">This title makes a web address another article already uses. Change the title, or type a different web address below.</span> : null}
      </label>
      <label className={addressClash && !addressFromTitle ? "admin-field-error" : undefined}>
        Web address
        <input name="slug" maxLength={80} defaultValue={fields.slug} placeholder="Leave blank to create it from the title" aria-invalid={addressClash && !addressFromTitle ? true : undefined} />
        <span className="admin-help">This becomes the article link, such as /blog/battery-tips. Each article needs a different one. If you leave it blank, it is created from the title.</span>
      </label>
      <label>
        Category
        <input name="category" required maxLength={80} defaultValue={fields.category} placeholder="Repair guide" />
      </label>
      <label>
        Short summary
        <textarea name="excerpt" required maxLength={500} defaultValue={fields.excerpt} placeholder="Shown on the blog list, under the title." />
      </label>
      <label>
        Cover image
        {chosenImage || (post?.imageUrl && !fields.removeImage) ? (
          <img className="blog-cover-preview" src={chosenImage?.url || post?.imageUrl || ""} alt="" />
        ) : (
          <span className="admin-help">Optional. Shown on the blog card and at the top of the article. Use a JPEG, PNG, or WebP.</span>
        )}
        <input name="image" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={chooseImage} />
        {chosenImage ? <span className="admin-help">Selected {chosenImage.name}. It is saved when you publish.</span> : null}
        {imageWarning ? <span className="admin-help">Choose the cover image again. A picture cannot be kept when the form needs a correction.</span> : null}
      </label>
      {post?.imageUrl ? (
        <label className="admin-check">
          <input type="checkbox" name="removeImage" value="1" defaultChecked={fields.removeImage} />
          Remove the current cover image
        </label>
      ) : null}
      <BlogBodyEditor initialHtml={fields.body} />
      <label className="admin-check">
        <input type="hidden" name="published" value="0" />
        <input type="checkbox" name="published" value="1" defaultChecked={fields.published} />
        Show on the website
      </label>
      <div className="admin-form-actions">
        <button className="admin-primary" type="submit">
          {post ? "Save article" : "Publish article"}
        </button>
        <a href="/admin/blog">Cancel</a>
      </div>
    </form>
  );
}
