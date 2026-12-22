# Deploying while the app is open

What happens to a tab that's open when a deploy goes live, the rules that keep it safe, and how it moves onto the new build. [`process-deploy.md`](process-deploy.md) covers how deploys run. limicon-app uses the same scheme ([`reference-limiconapp.md`](reference-limiconapp.md)).

## What a deploy does to an open tab

A deploy replaces the Worker and its static assets for every request at once, including requests from tabs loaded before it. Cloudflare keeps no old versions running for them, and the old build's code files are gone.

The tab keeps running its old JavaScript. React Router moves it onto the new build in two cases:

- **A route the tab hasn't discovered yet.** The tab asks the server for that part of the route list, sees the build has changed, and loads the page whole.
- **Code the tab hasn't loaded yet.** The old build's file is gone, so the import fails and React Router reloads the page the tab is on, not the one it was going to. The app then sends it on ([below](#moving-a-tab-onto-the-new-build)).

Nothing else is checked. Once a tab has loaded a page's code, its loaders, actions and fetchers go to the new server with the old code's requests, and the old code shows what comes back.

## Compatibility rules

Each change must leave an old tab's requests either working as before or rejected, never accepted and misread.

1. **A name keeps its meaning.** Form fields, `intent` values, route params and loader fields never take a new meaning. A new meaning gets a new name.
2. **Actions reject what they don't recognize.** An unknown `intent` gets a 400, and a missing or malformed field fails validation. With rule 1, an old request either means what it always meant or is rejected.
3. **A rejection leads to Reload.** After a form, the error page offers Reload once it knows the tab is stale. Where members write, such as profiles, desires and comments, a rejected action returns its error rather than throwing it, so the form stays on the page with its text.
4. **Keeping an old request shape working is optional.** It's worth it only when a rejection would cost someone their writing and rule 3 can't save it. Remove the old shape after a set time, not a number of deploys.

A loader that stops returning a field an old page reads can make that page fail to render. The error page then reloads it onto the new build ([below](#moving-a-tab-onto-the-new-build)).

Migrations aren't yet required to work with the code already live ([`process-deploy.md`](process-deploy.md)). These rules cover the app's requests, not the database.

## Spotting a new build

- **Build ID.** `vite.config.ts` stamps each build with the time it was made (`app/lib/build-id.ts`), the same in its browser and server code. The dev server and tests use `dev`.
- **`/version`** returns the live build. No sign-in is needed. A tab sends its own build as `?build=`, which the server ignores. It's there so Workers Logs show how old open tabs get.
- **Tabs check `/version`** when someone comes back to them: on focus or when the tab becomes visible, at most every 10 minutes, never while hidden. A tab stops checking once it knows it's stale. The error page checks once when it appears.

The logic is in `app/lib/stale-tab.ts`, with tests beside it. The browser side is `app/components/use-stale-tab.ts`.

## Moving a tab onto the new build

Nothing reloads while someone might be typing.

- **The next page loads whole.** Once a tab is stale, an in-app navigation to another page becomes a full page load, which brings in the new build. Form posts are left alone so their typed input stays on the page.
- **A cut-off navigation resumes.** A tab that doesn't know it's stale yet finds out when a page's code is missing, and React Router reloads the page it's on. While each page navigation loads, the tab remembers in `sessionStorage` where it's going, and after a reload within 10 seconds on the page it left, it goes on there. A tap that met a deploy costs one full page load instead of looking like nothing happened.
- **New-version banner.** A stale tab shows "A new version of the Lume app is ready. Please Reload." at the bottom of the screen. It doesn't block the page. A dismissal keeps it away for 8 hours.
- **Back to a page that was being left.** After a whole page load, Back can restore the old page from the browser's memory, still halfway through leaving. React Router would fail that navigation and show an error under the address of the page the member just came back from, so the tab reloads the restored page instead (`e2e/back-after-deploy.spec.ts`).
- **Error pages.** An error page has nothing typed to lose, so on a stale tab it reloads by itself, once per old build (remembered in `sessionStorage`), and a page that keeps failing can't keep reloading. After that, or when the last thing sent was a form, it says a new version is out and offers Reload: a silent reload after a form could look as though it had saved. Every `ErrorBoundary` gets this from `useStaleErrorPage` and `StaleErrorNotice`.

## Open questions

- **How long do stale tabs live?** Workers Logs record each `/version?build=` request. A few weeks of them would show whether rule 4 is ever needed, and for how long.
- **Returning errors on writing pages.** Rule 3's returned errors haven't been checked across every writing action.
