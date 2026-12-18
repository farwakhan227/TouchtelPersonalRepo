import { revalidatePath } from "next/cache";
import { canEditOrderDetails } from "@/lib/admin/permissions";
import { requireApiCapability } from "@/lib/server/admin/access";
import { createExpense, deleteExpense, ExpenseError, setCashBalance, updateExpense } from "@/lib/server/admin/expenses";
import { adminRedirect, adminURL } from "@/lib/server/admin/redirect";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  "invalid-cash": "invalid-cash",
  "invalid-type": "invalid-type",
  "invalid-amount": "invalid-amount",
  "invalid-date": "invalid-date",
  "insufficient-cash": "insufficient-cash",
  "invalid-payment": "invalid-payment",
  "invalid-split": "invalid-split",
  "not-found": "not-found",
  forbidden: "forbidden",
};

export async function POST(request: Request) {
  const form = await request.formData();
  const action = String(form.get("_action") ?? "create");
  try {
    const gate = await requireApiCapability(request, "payments");
    if (gate.denied || !gate.admin) return gate.denied;
    if (!canEditOrderDetails(gate.admin.role)) {
      return adminRedirect(adminURL("/admin/expenses?error=forbidden", request));
    }
    if (action === "cash") {
      await setCashBalance(form, gate.admin.id);
    } else if (action === "update") {
      await updateExpense(form, gate.admin.id);
    } else if (action === "delete") {
      await deleteExpense(String(form.get("id") ?? ""));
    } else {
      await createExpense(form, gate.admin.id);
    }
    revalidatePath("/admin/expenses");
    revalidatePath("/admin");
    const url = adminURL("/admin/expenses", request);
    url.searchParams.set("saved", action === "delete" ? "deleted" : "1");
    return adminRedirect(url);
  } catch (error) {
    const code = error instanceof ExpenseError ? error.code : "unavailable";
    if (!(error instanceof ExpenseError)) console.error("Expense action failed");
    const url = adminURL("/admin/expenses", request);
    url.searchParams.set("error", messages[code] ?? "unavailable");
    return adminRedirect(url);
  }
}
