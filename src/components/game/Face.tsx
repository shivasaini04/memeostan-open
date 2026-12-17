/** A citizen's face, or the palace's crown. The name always stands next to it. */
export default function Face({ face, size = 48 }: { face: string | null; size?: number }) {
  if (!face) {
    return (
      <span className="face palace" style={{ width: size, height: size }}>
        <Crown />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="face" src={`/faces/${face}.jpg`} alt="" width={size} height={size} />;
}

export const Crown = () => (
  <svg viewBox="0 0 64 48" aria-hidden="true">
    <path d="M6 38 4 10l14 12L32 4l14 18 14-12-2 28zM6 41h52v6H6z" />
  </svg>
);
