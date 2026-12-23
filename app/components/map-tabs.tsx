import { NavLink } from "react-router";

import { pillLink } from "~/components/pill-link";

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
          className={({ isActive }) => pillLink(isActive)}
        >
          {map.label}
        </NavLink>
      ))}
    </nav>
  );
}
