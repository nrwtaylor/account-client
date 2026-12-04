// account-client: talk to Account's hidden /bridge iframe (same origin) over postMessage.
// No Firebase, no config. Tokens stay in memory; the login itself is persisted by Account's Firebase SDK.
import { MESSAGE, PROTOCOL_VERSION } from "./protocol.js";
export { MESSAGE, PROTOCOL_VERSION };

const FRAME_NAME = "account-bridge";          // window.name of the bridge iframe; lets an app detect it is running INSIDE that frame
const LOOP_KEY = "account-client:signin-at";   // sessionStorage flag only: a timestamp, never a token
const LOOP_WINDOW_MS = 15000;
const store = (win) => { try { return win.sessionStorage ?? null; } catch { return null; } };

export function createAccountClient({ accountUrl = "/account", timeout = 10000, env } = {}) {
  const win = env?.window ?? window;
  const doc = env?.document ?? document;
  // If /account/bridge is mis-routed to this app (e.g. a dev server's history fallback), the app boots inside the bridge
  // iframe and would create another bridge iframe, and so on. Refuse, loudly, instead of nesting.
  if (win.name === FRAME_NAME) throw Object.assign(new Error("account-client: this app is being served inside Account's bridge frame. Route /account/* to Account, not to this app."), { code: "account/nested" });
  const origin = win.location.origin;
  const base = new URL(accountUrl, origin);
  if (base.origin !== origin) throw new Error("account-client: Account must be on the same origin as this app");
  const basePath = base.pathname.replace(/\/+$/, "");

  let user = null, settled = false, seq = 0, destroyed = false;
  const listeners = new Set(), pending = new Map();
  let resolveReady, rejectReady;
  const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
  ready.catch(() => {});                                   // avoid unhandled rejection when nobody awaits it
  const readyTimer = setTimeout(() => { if (!settled) rejectReady(new Error("account-client: Account bridge did not respond")); }, timeout);

  const frame = doc.createElement("iframe");
  frame.name = FRAME_NAME;
  function onMessage(ev) {
    if (ev.origin !== origin || ev.source !== frame.contentWindow) return;       // only our own bridge frame
    const m = ev.data;
    if (!m || typeof m !== "object" || typeof m.type !== "string") return;
    if (m.v !== undefined && m.v !== PROTOCOL_VERSION) {
      if (!settled) { settled = true; clearTimeout(readyTimer); rejectReady(new Error(`account-client: protocol v${PROTOCOL_VERSION} does not match Account's v${m.v}; update account-client`)); }
      return;
    }
    if (m.type === MESSAGE.AUTH) {
      user = m.user ?? null;
      if (user) { try { store(win)?.removeItem(LOOP_KEY); } catch {} }       // signed in: the guard has done its job
      if (!settled) { settled = true; clearTimeout(readyTimer); resolveReady(user); }
      listeners.forEach((fn) => fn(user));
    } else if (m.type === MESSAGE.TOKEN || m.type === MESSAGE.RESULT) {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id); clearTimeout(p.timer);
      m.ok ? p.resolve(m) : p.reject(Object.assign(new Error(m.error || "Request failed"), { code: m.code }));
    }
  }
  win.addEventListener("message", onMessage);              // listen BEFORE the frame loads so the first message is not missed
  frame.src = `${basePath}/bridge`;
  frame.title = "account"; frame.hidden = true; frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  if (frame.style) frame.style.display = "none";
  frame.addEventListener?.("load", () => frame.contentWindow?.postMessage({ v: PROTOCOL_VERSION, type: MESSAGE.HELLO }, origin));
  doc.body.appendChild(frame);

  async function request(type, payload = {}) {
    if (destroyed) throw new Error("account-client: destroyed");
    await ready;
    return new Promise((resolve, reject) => {
      const id = String(++seq);
      const timer = setTimeout(() => { pending.delete(id); reject(new Error("account-client: request timed out")); }, timeout);
      pending.set(id, { resolve, reject, timer });
      frame.contentWindow.postMessage({ v: PROTOCOL_VERSION, type, id, ...payload }, origin);
    });
  }

  const getToken = async ({ forceRefresh = false } = {}) => (await request(MESSAGE.GET_TOKEN, { forceRefresh })).token;

  return {
    ready,                                                  // resolves with the user (or null) once Account has answered
    getUser: () => user,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    getToken,
    // fetch() with Authorization: Bearer <token>; retries once with a forced refresh on 401.
    async fetch(input, init = {}) {
      const go = async (force) => { const headers = new Headers(init.headers); headers.set("Authorization", `Bearer ${await getToken({ forceRefresh: force })}`); return win.fetch(input, { ...init, headers }); };
      const res = await go(false);
      return res.status === 401 ? go(true) : res;
    },
    // guard:true (used by RequireAccount) refuses a second automatic redirect within 15s instead of looping forever.
    signIn({ next, mode = "signin", guard = false } = {}) {
      if (guard) {
        const st = store(win), now = Date.now();
        if (st && now - Number(st.getItem(LOOP_KEY) || 0) < LOOP_WINDOW_MS)
          throw Object.assign(new Error("account-client: sign-in redirect loop stopped. Account says you are signed in, but this app's bridge reports signed out."), { code: "account/redirect-loop" });
        try { st?.setItem(LOOP_KEY, String(now)); } catch {}
      }
      const to = next ?? `${win.location.pathname}${win.location.search}${win.location.hash}`;
      win.location.assign(`${basePath}/auth/${mode}?next=${encodeURIComponent(to)}`);
    },
    async signOut() { await request(MESSAGE.SIGN_OUT); },
    destroy() { destroyed = true; clearTimeout(readyTimer); win.removeEventListener("message", onMessage); frame.remove?.(); pending.forEach((p) => clearTimeout(p.timer)); pending.clear(); listeners.clear(); },
  };
}
