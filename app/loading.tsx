export default function Loading() {
  return (
    <div
      role="status"
      className="flex min-h-[45vh] flex-col items-center justify-center gap-5 text-brass"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 64 64"
        className="size-14 motion-safe:animate-spin"
        fill="none"
        stroke="currentColor"
      >
        <circle cx="32" cy="32" r="24" opacity=".25" />
        <path d="M8 32a24 24 0 0 1 40-18" strokeWidth="2" strokeLinecap="round" />
        <path d="M32 4l5 23 18 5-18 5-5 23-5-23-18-5 18-5Z" fill="currentColor" fillOpacity=".25" />
        <path d="M32 4v28l5-5zM32 60V32l-5 5z" fill="currentColor" />
      </svg>
      <span className="text-sm tracking-widest">Loading…</span>
    </div>
  );
}
