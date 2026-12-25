type IconProps = { className?: string };

export function StudioNavIcon({
  name,
  className,
}: {
  name:
    | 'plus'
    | 'chart'
    | 'play'
    | 'flag'
    | 'recipe'
    | 'message'
    | 'messageCheck'
    | 'clipboard'
    | 'shield'
    | 'compass'
    | 'quote'
    | 'menu'
    | 'close'
    | 'collapse'
    | 'expand';
  className?: string;
}) {
  const props = { className, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true as const };
  switch (name) {
    case 'plus':
      return (
        <svg {...props}>
          <path d="M12 5.5v13M5.5 12h13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'chart':
      return (
        <svg {...props}>
          <path d="M4.5 19.5h15" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          <path d="M7 16.5V11M12 16.5V7.5M17 16.5v-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'play':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M10.25 8.25v7.5l6-4.5-6-3Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'flag':
      return (
        <svg {...props}>
          <path
            d="M7 20.5V5.25M7 5.25h8.4c.7 0 1.1.8.7 1.35L14.4 9l1.7 2.4c.4.55 0 1.35-.7 1.35H7"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'recipe':
      return (
        <svg {...props}>
          <path
            d="M8 4.5h8.2A1.8 1.8 0 0 1 18 6.3V19a1.5 1.5 0 0 1-1.5 1.5H8A2.5 2.5 0 0 1 5.5 18V7A2.5 2.5 0 0 1 8 4.5Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M9 9h6.5M9 12.25h6.5M9 15.5h4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'message':
      return (
        <svg {...props}>
          <path
            d="M5.5 6.5h13A1.5 1.5 0 0 1 20 8v7.2a1.5 1.5 0 0 1-1.5 1.5H10l-3.8 2.6V16.7H5.5A1.5 1.5 0 0 1 4 15.2V8A1.5 1.5 0 0 1 5.5 6.5Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path d="M8 10.2h8M8 13.2h5.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'messageCheck':
      return (
        <svg {...props}>
          <path
            d="M5.5 6.5h13A1.5 1.5 0 0 1 20 8v7.2a1.5 1.5 0 0 1-1.5 1.5H10l-3.8 2.6V16.7H5.5A1.5 1.5 0 0 1 4 15.2V8A1.5 1.5 0 0 1 5.5 6.5Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M8.4 11.6 10.3 13.4l5-5"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'clipboard':
      return (
        <svg {...props}>
          <rect x="5" y="4" width="14" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M8.5 9.5h7M8.5 13h5M9.2 17.2l1.5 1.4 3.6-3.8"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'shield':
      return (
        <svg {...props}>
          <path
            d="M12 3.5 19 7v5.5c0 4.2-2.8 7.2-7 8.5-4.2-1.3-7-4.3-7-8.5V7l7-3.5Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 12.2 11.2 14l3.5-4"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'compass':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="m14.8 9.2-1.4 4.2-4.2 1.4 1.4-4.2 4.2-1.4Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'quote':
      return (
        <svg {...props}>
          <path
            d="M9.2 16.5c-1.7 0-3-1.2-3-2.8 0-2.4 1.7-4.4 3.8-5.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <path
            d="M17.2 16.5c-1.7 0-3-1.2-3-2.8 0-2.4 1.7-4.4 3.8-5.2"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'menu':
      return (
        <svg {...props}>
          <path d="M5 7.5h14M5 12h14M5 16.5h14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'close':
      return (
        <svg {...props}>
          <path d="m7 7 10 10M17 7 7 17" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      );
    case 'collapse':
      return (
        <svg {...props}>
          <path d="M14.5 6.5 9 12l5.5 5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'expand':
      return (
        <svg {...props}>
          <path d="M9.5 6.5 15 12l-5.5 5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    default:
      return null;
  }
}

export type { IconProps };
