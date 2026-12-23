/** A link to another site, opened in a new tab without telling that site where it was followed from. */
export function ExternalLink({ children, ...link }: { href: string } & React.ComponentProps<"a">) {
  return (
    <a target="_blank" rel="noopener noreferrer" {...link}>
      {children}
    </a>
  );
}
