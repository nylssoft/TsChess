let locale = "";
let translations = new Map<string, string>();

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
    const response = await fetch(url, init);
    if (!response.ok) {
        if (response.headers.get("content-type")?.includes("application/json")) {
            const error: unknown = await response.json();
            if (typeof error === "object" && error !== null && "title" in error && typeof error.title === "string") {
                throw new Error(error.title);
            }
        }
        throw new Error(`${response.status} ${response.statusText}`);
    }
    return response.json();
}

function storage(scope: "localStorage" | "sessionStorage", key: string, value?: string | null): string | null {
    if (value === undefined) return window[scope].getItem(key);
    if (value === null) window[scope].removeItem(key);
    else window[scope].setItem(key, value);
    return null;
}

export const utils = {
    async set_locale(): Promise<void> {
        locale = this.get_locale();
        const url = await fetchJson(`/api/pwdman/locale/url/${encodeURIComponent(locale)}`);
        if (typeof url !== "string") throw new Error("Invalid locale URL");
        const result = await fetchJson(new URL(url, window.location.origin).href);
        if (!result || typeof result !== "object" || Array.isArray(result)) throw new Error("Invalid translations");
        translations = new Map(Object.entries(result).map(([key, value]) => {
            if (typeof value !== "string") throw new Error(`Invalid translation: ${key}`);
            return [key, value];
        }));
        document.documentElement.lang = locale;
    },
    get_locale(): string {
        return locale || storage("sessionStorage", "portal-display-locale") || storage("localStorage", "locale") ||
            storage("sessionStorage", "locale") || navigator.language;
    },
    fetch_api_call(url: string, init: RequestInit | undefined, resolve: (value: unknown) => void, reject?: (message: string) => void): void {
        void fetchJson(url.startsWith("/") ? url : `/${url}`, init).then(resolve).catch((error: unknown) => {
            console.error(error);
            if (reject) reject(error instanceof Error ? error.message : String(error));
        });
    },
    fetch_photo(name: string, resolve: (value: unknown) => void, reject: (message: string) => void): void {
        const token = this.get_authentication_token();
        this.fetch_api_call(`/api/pwdman/photo?username=${encodeURIComponent(name)}`, token ? { headers: { token } } : undefined, resolve, reject);
    },
    get_authentication_token(): string | undefined {
        const value = storage("sessionStorage", "pwdman-state");
        if (!value) return undefined;
        const state: unknown = JSON.parse(value);
        if (state && typeof state === "object" && "token" in state && typeof state.token === "string" &&
            "requiresPass2" in state && !state.requiresPass2) return state.token;
        return undefined;
    },
    get_session_storage: (key: string) => storage("sessionStorage", key),
    get_local_storage: (key: string) => storage("localStorage", key),
    set_session_storage: (key: string, value: string) => storage("sessionStorage", key, String(value)),
    set_local_storage: (key: string, value: string) => storage("localStorage", key, String(value)),
    remove_session_storage: (key: string) => storage("sessionStorage", key, null),
    remove_local_storage: (key: string) => storage("localStorage", key, null),
    is_mobile: () => window.matchMedia("(max-width: 480px)").matches,
    is_debug: () => new URLSearchParams(window.location.search).has("debug"),
    debug: (value: unknown) => console.debug(value),
};

export function _T(key: string, ...args: (string | number)[]): string {
    const parts = key.split(":");
    const values = parts.length > 1 ? parts.slice(1).map(value => value.replaceAll("\\\\", "\\").replaceAll("\\;", ":")) : args;
    return (translations.get(parts[0]) ?? parts[0]).replace(/\{(\d+)\}/g, (match, index: string) => {
        const value = values[Number(index)];
        return value === undefined ? match : String(value);
    });
}
