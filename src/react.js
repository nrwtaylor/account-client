import { createContext, createElement as h, useContext, useEffect, useMemo, useState } from "react";
import { createAccountClient } from "./index.js";

const Ctx = createContext(null);

// status: "loading" | "signedIn" | "signedOut" | "error"
export function AccountProvider({ accountUrl = "/account", children }) {
  const [client, setClient] = useState(null);
  const [state, setState] = useState({ status: "loading", user: null });
  useEffect(() => {
    let on = true;
    let c;
    try { c = createAccountClient({ accountUrl }); }
    catch (e) { console.error(e.message); setState({ status: "error", user: null }); return; }   // e.g. served inside the bridge frame
    const apply = (u) => on && setState({ status: u ? "signedIn" : "signedOut", user: u });
    setClient(c);
    c.ready.then(apply).catch(() => on && setState({ status: "error", user: null }));
    const off = c.onChange(apply);
    return () => { on = false; off(); c.destroy(); setClient(null); };
  }, [accountUrl]);
  const value = useMemo(() => ({
    ...state,
    getToken: (o) => client.getToken(o), fetch: (...a) => client.fetch(...a),
    signIn: (o) => client.signIn(o), signOut: () => client.signOut(),
  }), [state, client]);
  return h(Ctx.Provider, { value }, children);
}
export const useAccount = () => useContext(Ctx);

// Renders children only when signed in; sends signed-out visitors to Account's sign-in page and back.
// If that redirect would repeat within 15s, it stops and shows a message instead of looping.
export function RequireAccount({ children, fallback = null, required = true }) {
  const a = useAccount();
  const [loop, setLoop] = useState(null);
  useEffect(() => {
    if (!required || a?.status !== "signedOut") return;      // not required: never redirect
    try { a.signIn({ guard: true }); } catch (e) { setLoop(e); }
  }, [required, a?.status]); // eslint-disable-line
  if (!required || a?.status === "signedIn") return children;
  if (loop) return h("p", { role: "alert" }, loop.message);
  return fallback;
}
