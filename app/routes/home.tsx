import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network" }];
}

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-3xl font-semibold">Lume Network</h1>
      <p className="mt-4">Hello, world.</p>
    </main>
  );
}
