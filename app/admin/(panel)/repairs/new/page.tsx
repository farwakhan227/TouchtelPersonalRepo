import { WalkInRepairForm } from "@/components/admin/walk-in-repair-form";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create Repair · Admin" };

export default function CreateRepairPage() {
  return (
    <div className="admin-catalog">
      <WalkInRepairForm />
    </div>
  );
}
