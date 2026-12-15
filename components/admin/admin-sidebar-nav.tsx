"use client";

import { adminNavigationForRole } from "@/components/admin/admin-nav";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {ProductListLink} from './product-list-link';

function isCurrent(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminSidebarNav({ role, onNavigate }: { role: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const navigation = adminNavigationForRole(role);

  return (
    <div className="admin-nav-panel">
      <div className="admin-brand">
        <strong>TouchTel</strong>
        <span>Fix Your Phone</span>
      </div>
      <nav aria-label="Admin">
        {navigation.map((section) => (
          <section key={section.label} className="admin-nav-section" aria-label={section.label}>
            <p>{section.label}</p>
            <ul>
              {section.items.map((item) => {
                const Icon = item.icon;
                const current = isCurrent(pathname, item.href);
                return (
                  <li key={item.href}>
                    {item.href === '/admin/products' ? <ProductListLink aria-current={current ? 'page' : undefined} onClick={onNavigate}>
                      <Icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </ProductListLink> : <Link href={item.href} aria-current={current ? "page" : undefined} onClick={onNavigate}>
                      <Icon aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}
