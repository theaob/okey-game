/** Where the room server lives, and this device's player token. */
export function serverUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.hostname || "localhost"}:8787`;
}

export function storedToken(): string {
  let t = localStorage.getItem("okey.token") ?? "";
  if (!/^[a-z0-9]{16,40}$/.test(t)) {
    t = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("okey.token", t);
  }
  return t;
}
