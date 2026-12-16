/** A page's banner: a photo with the page's title over it. */
export function Masthead({ title, image }: { title: string; image: string }) {
  return (
    <div className="relative mx-auto mt-2.5 h-[34vw] max-h-[500px] min-h-[200px] max-w-[1366px] overflow-hidden">
      <img src={image} alt="" fetchPriority="high" className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-0 bg-[rgb(56_56_56/0.18)]" />
      <h1 className="absolute inset-x-9 top-1/2 -translate-y-1/2 text-center text-display font-bold text-white text-shadow-[2px_2px_8px_rgb(0_0_0/0.25)]">
        {title}
      </h1>
    </div>
  );
}
