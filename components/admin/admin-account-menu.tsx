"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, LogOut } from "lucide-react";

type AdminAccount = {
  name: string;
  email: string;
  role: string;
};

export function AdminAccountMenu({ admin }: { admin: AdminAccount }) {
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="admin-account-trigger h-10 border-[#d9dfe6] bg-white px-2.5 text-[#101113] shadow-none hover:bg-[#f4f6f8]"
        >
          <span className="admin-account-name">{admin.name}</span>
          <Badge className="border-transparent bg-[#f3f4f6] text-[#101113] capitalize">{admin.role}</Badge>
          <ChevronDown aria-hidden="true" />
          <span className="sr-only">Account menu</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56 border-[#e5e9ee] bg-white text-[#101113] shadow-md">
        <DropdownMenuLabel className="text-[#101113]">
          <span className="block text-sm font-semibold">{admin.name}</span>
          <span className="block text-xs font-normal text-[#5a6270]">{admin.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-[#e5e9ee]" />
        <DropdownMenuItem
          className="admin-menu-row"
          onSelect={() => {
            const form = document.getElementById("admin-logout-form");
            if (form instanceof HTMLFormElement) form.requestSubmit();
          }}
        >
          <LogOut aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <form id="admin-logout-form" action="/api/admin/logout" method="post" />
    </>
  );
}
