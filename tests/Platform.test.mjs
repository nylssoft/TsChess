import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let server;
let utils;
let translate;

before(async () => {
    server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom", optimizeDeps: { noDiscovery: true } });
    ({ utils, _T: translate } = await server.ssrLoadModule("/Platform.ts"));
    const makeStorage = () => {
        const values = new Map();
        return {
            getItem: key => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
            removeItem: key => values.delete(key),
        };
    };
    globalThis.window = { localStorage: makeStorage(), sessionStorage: makeStorage(), location: { origin: "http://localhost:8080" } };
    globalThis.document = { documentElement: {} };
});

after(async () => {
    await server.close();
    delete globalThis.window;
    delete globalThis.document;
});

test("prefers the portal language and retains standalone fallbacks", async t => {
    window.localStorage.setItem("locale", "de");
    window.sessionStorage.setItem("locale", "fr");
    window.sessionStorage.setItem("portal-display-locale", "en");
    assert.equal(utils.get_locale(), "en");
    window.sessionStorage.setItem("portal-display-locale", "de");
    window.localStorage.setItem("locale", "en");
    assert.equal(utils.get_locale(), "de");
    window.sessionStorage.removeItem("portal-display-locale");
    assert.equal(utils.get_locale(), "en");
    window.localStorage.removeItem("locale");
    assert.equal(utils.get_locale(), "fr");
    window.sessionStorage.removeItem("locale");
    assert.equal(utils.get_locale(), navigator.language);
    window.sessionStorage.setItem("portal-display-locale", "de");
    window.localStorage.setItem("locale", "en");

    const urls = [];
    t.mock.method(globalThis, "fetch", async url => {
        urls.push(url);
        return Response.json(urls.length === 1 ? "/locale/de.json" : { TURN: "Am Zug: {0}" });
    });
    await utils.set_locale();
    assert.deepEqual(urls, ["/api/pwdman/locale/url/de", "http://localhost:8080/locale/de.json"]);
    assert.equal(translate("TURN", "Computer"), "Am Zug: Computer");
    assert.equal(document.documentElement.lang, "de");
});
