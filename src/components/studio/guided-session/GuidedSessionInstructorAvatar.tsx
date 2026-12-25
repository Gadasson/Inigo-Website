'use client';

import LoadingRemoteImage from '@/components/LoadingRemoteImage';

type Props = {
  name: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md';
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '•';
  const first = parts[0]?.[0] ?? '';
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${second}`.toUpperCase();
}

export default function GuidedSessionInstructorAvatar({
  name,
  photoUrl,
  size = 'md',
}: Props) {
  return (
    <span
      className={`studio-on-behalf-avatar studio-on-behalf-avatar--${size}`}
      aria-hidden
    >
      {photoUrl ? (
        <LoadingRemoteImage src={photoUrl} alt="" className="studio-on-behalf-avatar__img" />
      ) : (
        <span className="studio-on-behalf-avatar__fallback">{initials(name)}</span>
      )}
    </span>
  );
}
