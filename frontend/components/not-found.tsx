import Link from "next/link";
import { NeighborhoodScene } from "@/components/neighborhood-scene";
import { Button } from "@/components/ui/button";
import "./not-found.css";

/** For an address that leads nowhere: what is wrong with it, and one way on. */
export function AddressNotFound({ title, text, href, action }: { title: string; text: string; href: string; action: string }) {
  return <section className="lost" aria-label={title}>
    <div className="lost-words"><h1>{title}</h1>
      <p>{text}</p>
      <Button asChild><Link href={href}>{action}</Link></Button></div>
    <span className="lost-orb" aria-hidden="true" />
    <NeighborhoodScene />
  </section>;
}
