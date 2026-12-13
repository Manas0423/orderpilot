"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  className,
  disabled,
  pendingLabel = "Saving…",
}: {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  pendingLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button className={className} type="submit" disabled={disabled || pending} aria-busy={pending}>
      <span className="button-content" data-pending={pending}>
        <span className="button-label button-idle-label">{children}</span>
        <span className="button-label button-pending-label">
          <span className="button-spinner" aria-hidden="true" />{pendingLabel}
        </span>
      </span>
    </button>
  );
}
