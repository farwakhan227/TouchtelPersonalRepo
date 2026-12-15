"use client";

import { AdminConfirmDelete } from "@/components/admin/admin-confirm-delete";

export function ExpenseDeleteButton({ id }: { id: string }) {
  return (
    <AdminConfirmDelete
      action="/api/admin/expenses"
      fields={{ _action: "delete", id }}
      buttonLabel="Delete"
      title="Delete expense?"
      description="Are you sure you want to delete the expense?"
    />
  );
}
