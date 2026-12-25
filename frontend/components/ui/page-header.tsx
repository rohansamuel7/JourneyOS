import type { ReactNode } from "react";

/** The top of every page: what it is, and beside that what you can do there. */
export function PageHeader({ title, status, description, back, children }: {
  title: string; status?: ReactNode; description?: ReactNode; back?: ReactNode; children?: ReactNode;
}) {
  return <header className="page-header">
    <div className="page-heading">
      {back}
      <div className="page-title"><h1>{title}</h1>{status}</div>
      {description && <p>{description}</p>}
    </div>
    {children && <div className="page-actions">{children}</div>}
  </header>;
}
