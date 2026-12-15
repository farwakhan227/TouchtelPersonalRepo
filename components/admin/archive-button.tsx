"use client";

export function ArchiveButton({ action, id, label }: { action: string; id: string; label: string }) {
  return (
    <form
      action={action}
      method="post"
      onSubmit={(event) => {
        if (!window.confirm(`Archive ${label}? It will be hidden from the admin lists.`)) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="_action" value="archive" />
      <input type="hidden" name="id" value={id} />
      <button className="admin-danger" type="submit">
        Archive
      </button>
    </form>
  );
}
