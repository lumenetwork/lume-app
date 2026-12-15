import { data } from "react-router";

import type { Route } from "./+types/not-found";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Page not found" }];
}

export function loader() {
  throw data(null, { status: 404 });
}

export default function NotFound() {
  return null;
}
