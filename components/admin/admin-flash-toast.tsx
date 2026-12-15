"use client";

import { toast } from "sonner";
import { useEffect } from "react";

export function AdminFlashToast({ message, tone }: { message: string; tone: "success" | "error" }) {
  useEffect(() => {
    const options = { id: "admin-flash", duration: 6000 };
    if (tone === "error") toast.error(message, options);
    else toast.success(message, options);
  }, [message, tone]);
  return null;
}
