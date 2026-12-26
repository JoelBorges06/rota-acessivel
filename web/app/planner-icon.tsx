const icons = {
  play: "M6 3v18l14-9z",
  pause: "M7 4v16M17 4v16",
  sound: "M3 9h4l6-5v16l-6-5H3zM16 8q4 4 0 8M19 5q7 7 0 14",
  repeat: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  straight: "M12 21V3m-7 7 7-7 7 7",
  right: "M6 21v-9q0-4 4-4h11m-6-6 6 6-6 6",
  left: "M18 21v-9q0-4-4-4H3m6-6-6 6 6 6",
  uturn: "M19 21V10a7 7 0 0 0-14 0v6m-4-4 4 4 4-4",
  shield: "M12 2 3 6v6c0 5 5 8 9 10 4-2 9-5 9-10V6ZM8 12l3 3 5-6",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v6m0-10v.5",

  ramp: "M2 19h20V6l-7 4m-5 3-8 6M14 5l-3 5 4 2-3 5",
  crossing: "M3 5h18M3 19h18M5 9v6m5-6v6m5-6v6m5-6v6",
  narrow: "M8 3v18M16 3v18M1 12h4l-2-2m2 2-2 2m20-2h-4l2-2m-2 2 2 2",
  hole: "M2 10h5l3 6h5l3-6h4M6 5h4m4 0h4M8 20h9",
  tactile:
    "M4 4h16v16H4zM8 8h.1m4 0h.1m4 0h.1M8 12h.1m4 0h.1m4 0h.1M8 16h.1m4 0h.1m4 0h.1",
  quiet: "M3 9h4l6-5v16l-6-5H3zM17 10l5 5m0-5-5 5",
  hill: "M2 18l7-10 5 6 3-4 5 8",
  blocked: "M3 8h18v8H3zM6 16v5m12-5v5M5 13l3-3m3 3 3-3m3 3 2-2",
  works: "M3 20h18M6 20l5-16h2l5 16M9 10h6M8 15h8",

  landmark: "M3 9h18L12 3 3 9ZM5 12v6m5-6v6m4-6v6m5-6v6M3 21h18",
  street: "M7 3 3 21M17 3l4 18M12 3v3m0 5v2m0 5v3",
  suggestion: "m9 6 6 6-6 6",
  walk: "M15 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M5 13l2-4 5-2 4 5 4 1M12 7l-2 7 5 3 1 5M10 14l-2 5-4 3",
  cane: "M6 7a4 4 0 1 1 8 0l-2 14M9 21h6M13 12h5l2 9M18 21h4",
  heart:
    "M3 11C0 4 8 1 12 7c4-6 12-3 9 4-1 3-9 10-9 10s-3-2-5-5M2 13h5l2-4 3 7 2-4h4",
  eye: "M2 12Q12-3 22 12Q12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  baby: "M3 3h3l2 8h13q-1 6-7 6H9l-2-6m6-3V3q6 0 7 5ZM10 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0M20 20a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  check: "M5 12l5 5L20 7",
  close: "M6 6l12 12M18 6 6 18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  back: "M20 12H4l6 6m-6-6 6-6",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01",
  plus: "M5 12h14M12 5v14",
  minus: "M5 12h14",
  gps: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M12 1v3m0 16v3M1 12h3m16 0h3",
  alert:
    "M10.3 4a2 2 0 0 1 3.4 0l8.2 14a2 2 0 0 1-1.7 3H3.8a2 2 0 0 1-1.7-3ZM12 9v5m0 3h.01",
  origin:
    "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  swap: "M7 20V4L3 8m4-4 4 4m6-4v16l-4-4m4 4 4-4",
  chair:
    "M12 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 8v6h8l3 6h2M9 10h6m-9 1a6 6 0 1 0 8 6",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  down: "M6 9l6 6 6-6",
  slope: "M3 20h18V7ZM3 10l10-6m-5-1 5 1-1 5",
  stairs: "M2 20h5v-5h5v-5h5V5h5",
  floor: "M2 10l4-4 5 6 5-5 6 5M2 18h4m4 0h4m4 0h4",
  route:
    "M8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 18h9a3 3 0 1 0 0-6H7a3 3 0 1 1 0-6h9M22 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};
export default function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={icons[name]} />
    </svg>
  );
}
