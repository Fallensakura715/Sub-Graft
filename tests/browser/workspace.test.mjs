import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { parse, stringify } from "yaml";
import { createServer } from "../../src/server/server.mjs";

// Run pnpm build, then pnpm test:browser. Use an existing Chromium via
// PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH or install a matching headless shell
// with pnpm exec playwright-core install chromium --only-shell.
let browser;
let server;
let origin;
const backend = "https://" + "long-name-".repeat(5) + "test.example.invalid";

before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
});

after(async () => {
  await browser?.close();
  await server?.[Symbol.asyncDispose]();
});

function button(root, name) {
  return root.getByRole("button", { name, exact: true });
}

async function workspace(t, width, height, locale = "zh-CN") {
  const context = await browser.newContext({
    viewport: { width, height }, locale, colorScheme: "dark",
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin && !url.pathname.startsWith("/api/") && route.request().method() === "GET") {
      return route.continue();
    }
    if ([origin, backend].includes(url.origin) && ["/api/health", "/api/storage/test"].includes(url.pathname)) {
      return route.fulfill({ json: { ok: true, version: 2, storage: ["default"] } });
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(origin);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await button(dialog, /^(确定|Continue)$/).click();
  await dialog.waitFor({ state: "hidden" });
  return page;
}

async function download(page, name) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button(page, name).click(),
  ]);
  return parse(await readFile(await file.path(), "utf8"));
}

async function addClashSource(page, pending) {
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("subgraft-v1"))?.clients.clash.rules.length);
  await page.route(origin + "/api/source", async (route) => {
    if (pending) await pending;
    const { id } = route.request().postDataJSON().sources[0];
    const node = { name: "香港 01", type: "socks5", server: "node.example.invalid", port: 1000 };
    return route.fulfill({ json: { entries: [{ id, nodes: [node] }] } });
  });
  const dialog = page.getByRole("dialog");
  await button(page, "添加订阅").click();
  await dialog.getByRole("textbox", { name: "订阅名称" }).fill("北岸");
  await dialog.getByRole("textbox", { name: "订阅链接" }).fill("https://nodes.example.invalid/fixture");
  await button(dialog, "添加订阅").click();
  await dialog.waitFor({ state: "hidden" });
}

async function editClashPreview(page) {
  await button(page, "预览配置").click();
  const dialog = page.getByRole("dialog");
  await button(dialog, "编辑").click();
  const editor = dialog.getByRole("textbox");
  assert.match(await editor.inputValue(), /^log-level: info$/m);
  return editor;
}

test("a second tab finishing a preset cannot roll back a saved YAML edit", async (t) => {
  const page = await workspace(t, 1280, 800);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("subgraft-v1"))?.clients.clash.rules.length);
  const other = await page.context().newPage();
  other.setDefaultTimeout(15000);
  const gate = Promise.withResolvers();
  await other.route(origin + "/presets/loon-simple.json", async (route) => {
    await gate.promise;
    return route.continue();
  });
  await other.goto(origin);
  await button(other, "Loon").click();
  const editor = await editClashPreview(page);
  await editor.fill((await editor.inputValue()).replace("log-level: info", "log-level: debug"));
  await editor.press("Control+s");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("subgraft-v1")).clients.clash.logLevel === "debug");
  gate.resolve();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("subgraft-v1")).clients.loon.rules.length);
  await page.reload();
  await button(page, "预览配置").click();
  assert.equal(parse(await page.getByRole("dialog").getByRole("textbox").inputValue())["log-level"], "debug");
});

test("remote YAML remains editable after an unrelated node cache arrives", async (t) => {
  const page = await workspace(t, 1280, 800);
  const gate = Promise.withResolvers();
  await addClashSource(page, gate.promise);
  const editor = await editClashPreview(page);
  await editor.fill((await editor.inputValue()).replace("log-level: info", "log-level: debug"));
  gate.resolve();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("subgraft-v1")).subscriptions[0].nodeCounts?.clash === 1);
  await editor.press("Control+s");
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("subgraft-v1")).clients.clash.logLevel === "debug");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await button(page, "预览配置").click();
  const result = parse(await page.getByRole("dialog").getByRole("textbox").inputValue());
  assert.equal(result["log-level"], "debug");
  assert.equal(result["proxy-providers"].北岸.url, "https://nodes.example.invalid/fixture");
});

test("two port edits in a Clash source apply prefix and suffix once at export", async (t) => {
  const page = await workspace(t, 1280, 800);
  await addClashSource(page);
  await page.getByText("1 个节点", { exact: true }).waitFor();
  const editor = await editClashPreview(page);
  const doc = parse(await editor.inputValue());
  doc["proxy-providers"].北岸.override = { "additional-prefix": "[北岸]", "additional-suffix": "!" };
  await editor.fill(stringify(doc));
  await editor.press("Control+s");
  const dialog = page.getByRole("dialog");
  await page.getByText(/配置修改已同步/).waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("radio", { name: "内嵌节点" }).click();
  await button(page, "更多订阅操作").click();
  await page.getByRole("menuitem", { name: "查看 / 编辑节点文件" }).click();
  const nodes = dialog.getByRole("textbox");
  for (const port of [2000, 3000]) {
    const raw = parse(await nodes.inputValue());
    assert.equal(raw.proxies[0].name, "香港 01");
    raw.proxies[0].port = port;
    await nodes.fill(stringify(raw));
    await nodes.press("Control+s");
    await page.getByText("已保存 1 个节点", { exact: true }).waitFor();
    const file = await download(page, "导出");
    assert.equal(file.proxies[0].name, "[北岸]香港 01!");
    assert.equal(file.proxies[0].port, port);
  }
});
