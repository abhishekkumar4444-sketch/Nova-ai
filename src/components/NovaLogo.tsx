interface NovaLogoProps {
  className?: string;
}

export function NovaLogo({ className = 'w-7 h-7' }: NovaLogoProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="10"
        className="fill-sky-600 dark:fill-sky-500"
      />
      <circle
        cx="18"
        cy="18"
        r="9.5"
        className="stroke-white/40"
        strokeWidth="1.5"
      />
      <path
        d="M12.5 23V13L23.5 23V13"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
