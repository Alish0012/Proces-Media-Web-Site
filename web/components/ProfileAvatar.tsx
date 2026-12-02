import { initials } from '@/lib/profiles';

export default function ProfileAvatar({
  name,
  url,
  className = '',
}: {
  name: string;
  url: string | null;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-surface-card ${className}`}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span className="font-display text-3xl font-semibold text-paper">{initials(name)}</span>
      )}
    </div>
  );
}
