/** The public website's pages about someone's account: signing in, joining, and where an application stands. */
export function AccountPage({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="container-narrow py-12">
      <h1 className="text-heading-1 font-medium text-brand-dark">{title}</h1>
      {children}
    </div>
  );
}

/** A white box on one of those pages, for a form or a choice. */
export function AccountBox({ className = "", children }: { className?: string; children: React.ReactNode }) {
  return <div className={`rounded-md border border-[#e3e3e3] bg-white p-6 ${className}`}>{children}</div>;
}
