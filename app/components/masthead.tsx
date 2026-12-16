/**
 * A page's banner: its title on a flat lilac field beside a square-cornered photo. The title never
 * sits on the photo itself.
 */
export function Masthead({ title, image }: { title: string; image: string }) {
  return (
    <div className="container-site mt-8">
      <div className="grid md:grid-cols-[5fr_7fr]">
        <div className="flex items-end bg-accent-tint p-6 md:p-12">
          <h1 className="text-display text-ink">{title}</h1>
        </div>
        <img
          src={image}
          alt=""
          fetchPriority="high"
          className="aspect-[16/9] size-full object-cover max-md:order-first md:aspect-auto md:h-[min(30vw,420px)] md:min-h-[240px]"
        />
      </div>
    </div>
  );
}
