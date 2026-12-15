import type { Metadata } from "next";
import { RepairPage } from "@/components/repair/repair-page";
import { getCurrentCustomer } from "@/lib/server/customer-auth";
import { publicPageMetadata } from "@/lib/seo";

export const metadata: Metadata = publicPageMetadata({
  title: "Book Cell Phone, Mac & Computer Repair Scarborough | TouchTel",
  description:
    "Book a phone, MacBook or laptop repair at TouchTel in Scarborough. Free diagnosis, no-obligation quote and a 90-day warranty. Request your repair online.",
  pathname: "/book-a-repair",
});
export const dynamic = "force-dynamic";

export default async function Page() {
  const customer = await getCurrentCustomer();
  return <RepairPage profile={customer ? { name: customer.name, email: customer.email, phone: customer.phone ?? "" } : null} />;
}
