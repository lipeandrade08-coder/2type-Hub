"use client";

import { useFormStatus } from "react-dom";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function SubmitButton({ children, pendingLabel, disabled, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button {...props} type="submit" disabled={pending || disabled} aria-busy={pending}
      aria-label={pending ? pendingLabel : props["aria-label"]}>
      {pending && !props["aria-label"] ? pendingLabel : children}
    </button>
  );
}
