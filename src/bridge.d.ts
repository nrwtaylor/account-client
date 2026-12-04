export { PROTOCOL_VERSION, MESSAGE } from "./index";
export function authMessage(user: unknown): { v: number; type: string; user: unknown };
export interface BridgeHandlerOptions {
  origin: string; parent: unknown; post: (message: unknown) => void;
  getToken: (forceRefresh: boolean) => Promise<{ token: string; expiresAt: number } | null>;
  signOut: () => Promise<void>;
  /** undefined until the stored login has been restored, then the user object or null. */
  getUser: () => unknown;
}
export function createBridgeHandler(opts: BridgeHandlerOptions): (event: { origin: string; source: unknown; data: unknown }) => Promise<void>;
