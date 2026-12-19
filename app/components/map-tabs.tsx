import { NavLink } from "react-router";

const maps = [
  { to: "/network", label: "Network Map" },
  { to: "/desires", label: "Desire Map" },
] as const;

/** Switches between the members' maps, which share the "Mapping" navigation item. */
export function MapTabs() {
  return (
    <nav aria-label="Maps" className="flex flex-wrap gap-2">
      {maps.map((map) => (
        <NavLink
          key={map.to}
          to={map.to}
          draggable={false}
          className={({ isActive }) =>
            `rounded-full border px-3 py-1.5 text-sm font-medium no-underline hover:no-underline ${
              isActive
                ? "border-accent bg-accent text-on-accent hover:text-on-accent"
                : "border-border-control text-ink hover:border-ink hover:text-ink"
            }`
          }
        >
          {map.label}
        </NavLink>
      ))}
    </nav>
  );
}
