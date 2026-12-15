import { useRef, useState } from "react";

import playOverlay from "~/assets/images/video-play.png";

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
        className="relative block"
      >
        <img
          src={`https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`}
          alt={`Play video: ${title}`}
          width={1280}
          height={720}
          className="w-full"
        />
        <span
          aria-hidden
          className="absolute inset-0 bg-[image:var(--play-image)] bg-size-[auto_100%] bg-center bg-no-repeat min-[1367px]:bg-size-[auto_350px]"
          style={{ "--play-image": `url(${playOverlay})` } as React.CSSProperties}
        />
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
