"use client";

import { AdminAccountMenu } from "@/components/admin/admin-account-menu";
import { adminPageTitle } from "@/components/admin/admin-nav";
import { AdminSidebarNav } from "@/components/admin/admin-sidebar-nav";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Toaster } from "@/components/ui/sonner";
import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { useState } from "react";

export function AdminShell({
  admin,
  children,
}: {
  admin: {
    name: string;
    email: string;
    role: string;
  };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const title = adminPageTitle(pathname);

  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
          <AdminSidebarNav role={admin.role} />
      </aside>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent
          side="left"
          className="admin-drawer w-[min(280px,85vw)] gap-0 border-0 bg-[#17191c] p-0 text-white sm:max-w-[280px]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Admin menu</SheetTitle>
            <SheetDescription>Sections in the admin panel</SheetDescription>
          </SheetHeader>
          <AdminSidebarNav role={admin.role} onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="admin-workspace">
        <header className="admin-topbar">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="admin-menu-button text-[#101113] hover:bg-[#eef1f4]"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
          >
            <Menu aria-hidden="true" />
          </Button>
          <h1 className="admin-page-title">{title}</h1>
          <AdminAccountMenu admin={admin} />
        </header>
        <div className="admin-content">{children}</div>
      </div>
      <Toaster theme="light" position="bottom-right" richColors closeButton duration={6000} />
    </div>
  );
}
