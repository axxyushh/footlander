import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = cva(
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control px-4 text-[0.9375rem] font-semibold transition-colors disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-lime text-lime-ink hover:bg-white",
        secondary: "border border-line-strong bg-raised text-text hover:border-soft",
        ghost: "text-soft hover:bg-raised hover:text-text",
        danger: "border border-red/60 text-red hover:bg-red hover:text-black",
      },
      size: { default: "", small: "min-h-9 px-3 text-sm pointer-coarse:min-h-11", icon: "w-11 px-0" },
    },
    defaultVariants: { variant: "primary", size: "default" },
  },
);

type Options = VariantProps<typeof variants> & { className?: string };

/** Button styles for links. Merged, so a class passed in replaces the one it conflicts with. */
export const buttonVariants = ({ className, ...options }: Options = {}) => cn(variants(options), className);

export function Button({ className, variant, size, asChild, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const classes = buttonVariants({ variant, size, className });
  return asChild ? <Slot.Root className={classes} {...props} /> : <button type={type} className={classes} {...props} />;
}
