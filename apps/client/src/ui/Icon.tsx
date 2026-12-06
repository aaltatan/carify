/** One drawn icon set (24 px grid, 1.75 stroke), so no glyph or emoji stands in for an icon. */
const PATHS = {
  back: ["M19 12H5", "m12 19-7-7 7-7"],
  next: ["m9 18 6-6-6-6"],
  down: ["m6 9 6 6 6-6"],
  plus: ["M12 5v14", "M5 12h14"],
  close: ["M18 6 6 18", "m6 6 12 12"],
  settings: ["M4 7h9", "M17 7h3", "M4 17h3", "M11 17h9", "M15 5v4", "M9 15v4"],
  car: [
    "M5 17H4a1 1 0 0 1-1-1v-3.5a1 1 0 0 1 .4-.8L6 10l1.7-3.4A2 2 0 0 1 9.5 5.5h5a2 2 0 0 1 1.8 1.1L18 10l2.6 1.7a1 1 0 0 1 .4.8V16a1 1 0 0 1-1 1h-1",
    "M9 17h6",
    "M6 10h12",
    "M5 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
    "M15 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  ],
  service: [
    "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z",
  ],
  fuel: ["M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16", "M3 21h12", "M4 10h10", "M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"],
  charging: ["M13 2 4 14h8l-1 8 9-12h-8l1-8z"],
  expense: ["M5 3v18l2.3-1.5L9.7 21l2.3-1.5 2.3 1.5 2.4-1.5L19 21V3l-2.3 1.5L14.3 3 12 4.5 9.7 3 7.3 4.5z", "M9 9h6", "M9 13h6"],
  gauge: ["m12 14 4-4", "M3.34 19a10 10 0 1 1 17.32 0"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13", "M10 11v5", "M14 11v5"],
  check: ["M20 6 9 17l-5-5"],
  edit: ["M12 20h9", "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"],
} as const;

export type IconName = keyof typeof PATHS;

/** Direction icons (back, next) mirror in right-to-left layouts. */
export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  const mirrored = name === "back" || name === "next";

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${className} shrink-0 ${mirrored ? "rtl:-scale-x-100" : ""}`}
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
