import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Encrypts tokens at rest (Electron's safeStorage: DPAPI on Windows, the keychain on macOS). */
export interface TokenCodec {
  available(): boolean;
  encrypt(plain: string): string;
  decrypt(stored: string): string;
}

interface StoredAccount {
  /** The session token, encrypted (base64) when the system offers encryption. */
  token: string;
  encrypted: boolean;
}

/**
 * One session token per server, in `accounts.json` in the app's data folder. The token never reaches a page: the API
 * proxy adds it to requests and reads new ones from responses.
 */
export class AccountStore {
  private accounts: Record<string, StoredAccount> = {};

  constructor(
    private readonly file: string,
    private readonly codec: TokenCodec,
  ) {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8")) as { accounts?: Record<string, StoredAccount> };
      for (const [origin, account] of Object.entries(raw.accounts ?? {})) {
        if (account && typeof account.token === "string" && typeof account.encrypted === "boolean") this.accounts[origin] = account;
      }
    } catch {
      // No accounts yet.
    }
  }

  token(origin: string): string | null {
    const account = this.accounts[origin];
    if (!account) return null;
    if (!account.encrypted) return account.token;
    try {
      return this.codec.decrypt(account.token);
    } catch {
      // Encrypted on another machine or account: sign in again.
      return null;
    }
  }

  setToken(origin: string, token: string | null): void {
    if (token === this.token(origin)) return;
    if (token) {
      const encrypted = this.codec.available();
      this.accounts[origin] = { token: encrypted ? this.codec.encrypt(token) : token, encrypted };
    } else {
      delete this.accounts[origin];
    }
    this.save();
  }

  private save(): void {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const temp = `${this.file}.tmp`;
      writeFileSync(temp, `${JSON.stringify({ accounts: this.accounts }, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
      renameSync(temp, this.file);
    } catch (error) {
      console.error("Couldn't save accounts", error);
    }
  }
}
