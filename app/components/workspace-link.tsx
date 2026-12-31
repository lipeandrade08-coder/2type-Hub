"use client";

import Link, { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className="link-spinner" aria-label="Carregando" role="status" /> : null;
}

export function WorkspaceLink({ href, children, className = "workspace-link", active }: {
  href: string;
  children: ReactNode;
  className?: string;
  active?: boolean;
}) {
  return (
    <Link href={href} className={className} aria-current={active ? "page" : undefined} prefetch={false}>
      {children}
      <Pending />
    </Link>
  );
}
