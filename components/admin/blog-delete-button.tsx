"use client";

export function BlogDeleteButton({ id, title }: { id: string; title: string }) {
  return (
    <form
      action="/api/admin/blog"
      method="post"
      onSubmit={(event) => {
        if (!window.confirm(`Delete “${title}”? It will be removed from the website.`)) event.preventDefault();
      }}
    >
      <input type="hidden" name="_action" value="delete" />
      <input type="hidden" name="id" value={id} />
      <button className="admin-danger" type="submit">
        Delete
      </button>
    </form>
  );
}
