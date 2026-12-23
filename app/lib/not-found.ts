/** A 404, to throw from a loader or action, or return from a route without a page. */
export const notFound = () => new Response("Not found", { status: 404 });
