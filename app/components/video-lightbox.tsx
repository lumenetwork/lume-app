import { useRef, useState } from "react";

/**
 * A YouTube video's thumbnail that plays the video in a dialog over the page. It's a link to the
 * video on YouTube until the page's JavaScript loads, and nothing loads from YouTube's player
 * until it's clicked.
 */
export function VideoLightbox({ videoId, title }: { videoId: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [playing, setPlaying] = useState(false);

  return (
    <>
      <a
        href={`https://www.youtube.com/watch?v=${videoId}`}
        onClick={(event) => {
          event.preventDefault();
          setPlaying(true);
          dialog.current?.showModal();
        }}
        className="group relative block"
      >
        <img
          src={`https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`}
          alt={`Play video: ${title}`}
          width={1280}
          height={720}
          className="w-full"
        />
        {/* A flat accent disc with a play triangle, which grows a little on hover. */}
        <span aria-hidden className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-20 items-center justify-center rounded-full bg-accent transition-transform duration-150 ease-[var(--ease-out)] group-hover:scale-[var(--hover-scale)] group-hover:bg-accent-hover motion-reduce:transform-none!">
            <svg viewBox="0 0 24 24" className="ml-1 size-8 fill-on-accent">
              <path d="M6 4l14 8-14 8z" />
            </svg>
          </span>
        </span>
      </a>

      <dialog
        ref={dialog}
        onClose={() => setPlaying(false)}
        // A click on the backdrop lands on the dialog itself, outside the video.
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        className="m-auto w-[min(90vw,160vh)] overflow-visible bg-transparent backdrop:bg-black/80"
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="absolute -top-10 right-0 cursor-pointer text-3xl leading-none text-white"
        >
          <span aria-hidden>×</span>
          <span className="sr-only">Close video</span>
        </button>
        {playing && (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
            title={title}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="aspect-video w-full"
          />
        )}
      </dialog>
    </>
  );
}
