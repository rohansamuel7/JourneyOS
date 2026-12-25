import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-(--field) max-w-full min-w-(--field) shrink-0 items-center justify-center gap-2 rounded-(--radius-control) border-2 px-5 py-1.5 text-center motion-safe:hover:-translate-y-0.5 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary font-bold text-primary-foreground motion-reduce:hover:bg-primary/85",
        outline: "border-border bg-surface font-semibold text-foreground hover:bg-background",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Button({
  className, variant, asChild = false, ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant, className }))} {...props} />;
}

export { Button, buttonVariants };
