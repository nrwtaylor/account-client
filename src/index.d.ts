export interface AccountUser { uid: string; email: string | null; emailVerified: boolean; name: string; providers: string[] }
export interface AccountClientOptions { accountUrl?: string; timeout?: number; env?: { window: any; document: any } }
export interface AccountClient {
  ready: Promise<AccountUser | null>;
  getUser(): AccountUser | null;
  onChange(fn: (user: AccountUser | null) => void): () => void;
  getToken(opts?: { forceRefresh?: boolean }): Promise<string>;
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
  signIn(opts?: { next?: string; mode?: "signin" | "signup"; guard?: boolean }): void;
  signOut(): Promise<void>;
  destroy(): void;
}
export const PROTOCOL_VERSION: number;
export const MESSAGE: Readonly<Record<"HELLO" | "GET_TOKEN" | "SIGN_OUT" | "AUTH" | "TOKEN" | "RESULT", string>>;
export function createAccountClient(opts?: AccountClientOptions): AccountClient;
