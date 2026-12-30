"use client";

import Link, { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className="link-spinner" aria-label="Carregando" role="status" /> : null;
}

export function WorkspaceLink({ href, children, prefetch }: {
  href: string;
  children: ReactNode;
  prefetch?: boolean;
}) {
  return (
    <Link href={href} className="workspace-link" prefetch={prefetch}>
      {children}
      <Pending />
    </Link>
  );
}
