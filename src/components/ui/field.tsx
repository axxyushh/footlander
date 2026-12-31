import { cloneElement, useId, type ComponentProps, type ReactElement } from "react";
import { cn } from "@/lib/utils";

const control =
  "min-h-11 w-full min-w-0 rounded-control border border-line-strong bg-surface px-3 text-base text-text placeholder:text-muted hover:border-soft disabled:opacity-50";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-24 py-2.5", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        control,
        "appearance-none truncate bg-[url('data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%2212%22%20height=%228%22%3E%3Cpath%20d=%22M1%201.5l5%205%205-5%22%20stroke=%22%2398a59e%22%20stroke-width=%221.6%22%20fill=%22none%22/%3E%3C/svg%3E')] bg-[length:12px_8px] bg-[position:right_0.8rem_center] bg-no-repeat pr-9",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

/** Label and control. Joined by ID, so the label's name does not also contain the control's value. */
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactElement<{ id?: string; "aria-describedby"?: string }>; className?: string }) {
  const generated = useId();
  const id = children.props.id ?? generated;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-soft">
        {label}
      </label>
      {cloneElement(children, { id, ...(hint ? { "aria-describedby": `${id}-hint` } : {}) })}
      {hint ? (
        <span id={`${id}-hint`} className="mt-1 block text-sm text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
