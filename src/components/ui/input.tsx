import * as React from "react";

import { cn } from "@/lib/utils";

/** Shared look of text fields: hairline border, soft focus ring. */
export const fieldClass =
  "rounded-lg border border-input bg-card shadow-[0_1px_1px_rgb(16_24_40/0.03)] transition-[border-color,box-shadow] placeholder:text-muted-foreground/75 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-9 w-full px-3 py-1.5 text-base file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground md:text-sm",
          fieldClass,
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
