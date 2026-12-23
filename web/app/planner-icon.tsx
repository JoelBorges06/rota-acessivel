const icons = {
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
