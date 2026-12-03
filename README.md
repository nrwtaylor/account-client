# account-client

For any React or Next app served from the **same origin** as [Account](../account). No Firebase, no config, no auth pages.
It embeds Account's hidden `/account/bridge` iframe and talks to it with `postMessage`. Plain ESM, no build step, TypeScript types included.

## Install (from GitHub, no registry)
```
npm i github:YOUR_GITHUB_USER/account-client#semver:^1.0.0
```
Releases are git tags (`v1.0.0`). Update with `npm update account-client`; the lockfile pins the exact commit.
The server running `npm ci` needs `git` and access to github.com.

## React / Next
```jsx
import { AccountProvider, useAccount, RequireAccount } from "account-client/react";

// _app.js
<AccountProvider accountUrl="/account"><Component {...pageProps} /></AccountProvider>

// anywhere
const { status, user, signOut, fetch: authFetch } = useAccount();   // status: loading | signedIn | signedOut | error
const res = await authFetch("/api/greywolf/getSubscriptions", { method: "POST", body: JSON.stringify({ user: user.uid }) });

// protect a page: signed-out visitors go to Account's sign-in and come back
<RequireAccount fallback={<p>Loading…</p>}>...</RequireAccount>
```

## Plain JS
```js
import { createAccountClient } from "account-client";
const account = createAccountClient({ accountUrl: "/account" });
const user = await account.ready;            // { uid, email, emailVerified, name, providers } or null
const token = await account.getToken();      // Firebase ID token, in memory only, refreshed by Account
await account.fetch(url, init);              // adds Authorization: Bearer <token>, retries once on 401
account.onChange((user) => {});  account.signIn({ next: "/back/here" });  await account.signOut();
```

## Requirements in your app
- Same origin as Account (the kit refuses otherwise).
- If your app sets a Content-Security-Policy, allow `frame-src 'self'`.
- Call greywolf exactly as subscription-site does (`user: uid` in the body, `Authorization: Bearer <token>`).

## Versions and the protocol
Apps and Account deploy separately, so messages carry `v` (see `src/protocol.js`). A mismatch fails with
"update account-client" instead of misbehaving. Bump `PROTOCOL_VERSION` only for breaking changes, and keep Account's
bridge accepting the previous version for a while. Releasing: edit version, `git tag vX.Y.Z && git push --tags`.

## `account-client/bridge`
Used only by Account's `/bridge` page (message handler, origin and source checks). Apps do not import it.
