import type { Metadata } from "next";
import { AddressNotFound } from "@/components/not-found";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return <AddressNotFound title="Page not found" text="No page has this address. Check it for a typing mistake, or start again from Today." href="/" action="Go to Today" />;
}
