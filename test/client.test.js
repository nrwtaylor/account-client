import test from "node:test";
import assert from "node:assert/strict";
import { createAccountClient, MESSAGE as T, PROTOCOL_VERSION } from "../src/index.js";
import { createBridgeHandler } from "../src/bridge.js";    // the REAL bridge handler Account's /bridge page uses

const ORIGIN = "https://example.com";

// A fake browser: window with message listeners, and an iframe whose contentWindow runs the REAL bridge handler.
function fakeEnv({ user = { uid: "u1", email: "a@b.co" }, bridge = true } = {}) {
  const listeners = new Set(); const nav = [];
  const win = { location: { origin: ORIGIN, pathname: "/reports", search: "?a=1", hash: "#h", assign: (u) => nav.push(u) },
    addEventListener: (t, fn) => t === "message" && listeners.add(fn), removeEventListener: (t, fn) => listeners.delete(fn),
    fetch: async (url, init) => ({ status: win.nextStatus?.shift() ?? 200, url, auth: new Headers(init.headers).get("Authorization") }) };
  const dispatch = (data, source, origin = ORIGIN) => listeners.forEach((fn) => fn({ data, source, origin }));
  let tokenN = 0; const state = { user };
  const frame = { style: {}, setAttribute() {}, remove() { frame.removed = true; }, addEventListener() {} };
  frame.contentWindow = { postMessage: (msg, target) => {
    assert.equal(target, ORIGIN);                                           // never "*"
    if (!bridge) return;
    createBridgeHandler({ origin: ORIGIN, parent: win, post: (m) => setTimeout(() => dispatch(m, frame.contentWindow), 0), getUser: () => state.user,
      getToken: async (force) => state.user && { token: `t${++tokenN}${force ? "f" : ""}`, expiresAt: 1 }, signOut: async () => { state.user = null; setTimeout(() => dispatch({ v: PROTOCOL_VERSION, type: T.AUTH, user: null }, frame.contentWindow), 0); } })
      ({ origin: ORIGIN, source: win, data: msg });
  } };
  return { win, dispatch, nav, state, frame, doc: { createElement: () => frame, body: { appendChild() {} } } };
}
const boot = (e, o = {}) => { const c = createAccountClient({ env: { window: e.win, document: e.doc }, timeout: 300, ...o }); setTimeout(() => e.dispatch({ v: PROTOCOL_VERSION, type: T.AUTH, user: e.state.user }, e.frame.contentWindow), 0); return c; };

test("ready resolves with the user; getToken and fetch use the bridge", async () => {
  const e = fakeEnv(); const c = boot(e);
  assert.equal((await c.ready).uid, "u1");
  assert.match(await c.getToken(), /^t\d+$/);
  const r = await c.fetch("/api/x"); assert.match(r.auth, /^Bearer t\d+$/);
  c.destroy(); assert.equal(e.frame.removed, true);
});

test("fetch retries once with a forced refresh on 401", async () => {
  const e = fakeEnv(); const c = boot(e); await c.ready;
  e.win.nextStatus = [401, 200]; const r = await c.fetch("/api/x");
  assert.equal(r.status, 200); assert.match(r.auth, /^Bearer t\d+f$/);
});

test("signed out: ready(null), getToken rejects with auth/no-user, signIn redirects with next", async () => {
  const e = fakeEnv({ user: null }); const c = boot(e);
  assert.equal(await c.ready, null);
  await assert.rejects(c.getToken(), { code: "auth/no-user" });
  c.signIn(); assert.equal(e.nav[0], "/account/auth/signin?next=" + encodeURIComponent("/reports?a=1#h"));
  c.signIn({ next: "/x", mode: "signup" }); assert.equal(e.nav[1], "/account/auth/signup?next=%2Fx");
});

test("onChange fires on sign out", async () => {
  const e = fakeEnv(); const c = boot(e); await c.ready; const seen = []; c.onChange((u) => seen.push(u));
  await c.signOut(); await new Promise((r) => setTimeout(r, 20)); assert.deepEqual(seen, [null]);
});

test("messages from other origins or other windows are ignored", async () => {
  const e = fakeEnv({ user: null }); const c = boot(e); await c.ready;
  e.dispatch({ type: T.AUTH, user: { uid: "evil" } }, e.frame.contentWindow, "https://evil.com");
  e.dispatch({ type: T.AUTH, user: { uid: "evil" } }, { other: true });
  assert.equal(c.getUser(), null);
});

test("bridge never answers -> ready rejects; cross-origin Account refused", async () => {
  const e = fakeEnv({ bridge: false }); const c = createAccountClient({ env: { window: e.win, document: e.doc }, timeout: 80 });
  await assert.rejects(c.ready, /did not respond/); c.destroy();
  assert.throws(() => createAccountClient({ accountUrl: "https://evil.com/account", env: { window: fakeEnv().win, document: fakeEnv().doc } }), /same origin/);
});

test("a bridge speaking another protocol version makes ready reject with a clear message", async () => {
  const e = fakeEnv(); const c = createAccountClient({ env: { window: e.win, document: e.doc }, timeout: 300 });
  setTimeout(() => e.dispatch({ v: PROTOCOL_VERSION + 1, type: T.AUTH, user: null }, e.frame.contentWindow), 0);
  await assert.rejects(c.ready, /update account-client/); c.destroy();
});

test("requests carry the protocol version", async () => {
  const e = fakeEnv(); const sent = []; const orig = e.frame.contentWindow.postMessage;
  e.frame.contentWindow.postMessage = (m, t) => { sent.push(m); return orig(m, t); };
  const c = boot(e); await c.ready; await c.getToken();
  assert.ok(sent.length && sent.every((m) => m.v === PROTOCOL_VERSION)); c.destroy();
});
