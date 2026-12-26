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

function buttonContaining(root, text) {
  return root.locator("button").filter({ hasText: text }).first();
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

// A visible bounding box alone doesn't catch an overlapping dock, inert toast
// or a horizontally clipped control. Check before Playwright can scroll it.
async function hittable(locator) {
  await locator.waitFor();
  assert.equal(await locator.evaluate((el) => {
    const { left, top, width, height, right, bottom } = el.getBoundingClientRect();
    return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight &&
      el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  }), true, String(locator));
}

async function download(page, name) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button(page, name).click(),
  ]);
  return parse(await readFile(await file.path(), "utf8"));
}

for (const [width, height] of [[844, 390], [1024, 600]]) {
  test("short window " + width + ": source actions stay above the dock", async (t) => {
    const page = await workspace(t, width, height);
    const dialog = page.getByRole("dialog");
    for (const name of ["添加订阅", "导入节点"]) {
      await hittable(button(page, name));
      await button(page, name).click();
      await page.getByRole("dialog", { name }).waitFor();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await button(page, "Clash").getAttribute("aria-pressed"), "true");
    }
    await button(page, "生成链接").scrollIntoViewIfNeeded();
    await hittable(button(page, "生成链接"));
  });
}

test("plain text import lets Tab and Shift+Tab leave without editing", async (t) => {
  const page = await workspace(t, 375, 667);
  await button(page, "导入节点").click();
  const editor = page.getByRole("textbox", { name: "节点内容" });
  const submit = button(page.getByRole("dialog"), "导入节点");
  await page.locator('dialog[open][data-open="true"]').waitFor();
  await hittable(submit);
  assert.ok(await submit.isDisabled());
  await editor.fill("  synthetic fixture");
  for (const key of ["Tab", "Shift+Tab"]) {
    await editor.focus();
    await page.keyboard.press(key);
    assert.ok(await editor.evaluate((el) => el !== document.activeElement));
    assert.equal(await editor.inputValue(), "  synthetic fixture");
  }
});

test("a file and pasted links append in native node files; editing the manual view is client-local", async (t) => {
  const page = await workspace(t, 1280, 800);
  await addClashSource(page);
  await page.getByText("1 个节点", { exact: true }).waitFor();
  const formats = [];
  await page.route(origin + "/api/parse-nodes", (route) => {
    formats.push(route.request().postDataJSON().inputFormat);
    return route.continue();
  });
  const dialog = page.getByRole("dialog");
  const content = dialog.getByRole("textbox", { name: "节点内容" });
  const submit = button(dialog, "导入节点");
  const more = button(dialog, "继续导入");
  const view = button(dialog, "查看节点文件");
  const ss = "ss://YWVzLTEyOC1nY206cGFzcw@198.51.100.2:443#HongKong";

  await button(page, "导入节点").click();
  await dialog.getByRole("combobox", { name: /来源格式/ }).click();
  await page.getByRole("option", { name: /Clash/ }).click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), button(dialog, "选择文件").click()]);
  await chooser.setFiles({
    name: "nodes.yaml", mimeType: "text/yaml",
    buffer: Buffer.from("proxies:\n  - {name: Tokyo, type: ss, server: 198.51.100.1, port: 443, cipher: aes-128-gcm, password: demo}"),
  });
  await submit.click();
  await more.waitFor();
  assert.equal(await dialog.getByRole("listitem").filter({ hasText: /新增 1/ }).count(), 7);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });

  await button(page, "导入节点").click();
  assert.equal(await content.inputValue(), "");
  await content.fill("invalid");
  await submit.click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await content.inputValue(), "invalid");
  await content.fill(ss);
  await content.press("Control+Enter");
  await more.click();
  assert.equal(await content.inputValue(), "");
  await content.fill(ss);
  await submit.click();
  await more.waitFor();
  assert.equal(await dialog.getByRole("listitem").filter({ hasText: /重复 1/ }).count(), 7);
  await more.click();
  await content.fill("tuic://11111111-1111-4111-8111-111111111111:demo@198.51.100.3:443?sni=example.org#Singapore");
  await submit.click();
  await view.waitFor();
  assert.equal(await dialog.getByRole("listitem").filter({ hasText: /已跳过/ }).count(), 3);
  await view.click();

  const manual = dialog.getByRole("radio", { name: "手动节点" });
  const all = dialog.getByRole("radio", { name: "全部节点" });
  assert.ok(await manual.isChecked());
  const editor = dialog.getByRole("textbox");
  const file = await download(page, "导出");
  assert.deepEqual(file, parse(await editor.inputValue()));
  assert.deepEqual(Object.keys(file), ["proxies"]);
  assert.deepEqual(file.proxies.map((n) => n.name), ["Tokyo", "HongKong", "Singapore"]);
  await editor.fill((await editor.inputValue()).replace("Tokyo", "Tokyo-Clash"));
  await all.click();
  await button(page.getByRole("alertdialog"), "保存并切换").click();
  await dialog.getByRole("radio", { name: "全部节点", checked: true }).waitFor();
  assert.ok(!(await editor.isEditable()));
  const combined = parse(await editor.inputValue());
  assert.equal(combined["proxy-providers"].北岸.url, "https://nodes.example.invalid/fixture");
  assert.equal(combined.proxies[0].name, "Tokyo-Clash");
  await manual.click();
  await dialog.getByRole("tab", { name: /^Xray/ }).click();
  assert.deepEqual(JSON.parse(await editor.inputValue()).outbounds.map((n) => n.tag), ["Tokyo", "HongKong"]);
  assert.deepEqual(formats, ["clash", "uri", "uri", "uri", "uri"]);
});

test("pasting a full sing-box config puts the proxy in the manual node file without fetching a subscription", async (t) => {
  const page = await workspace(t, 1280, 920);
  const requests = [];
  page.on("request", (request) => {
    if (/\/api\/(source|parse-nodes)/.test(request.url())) requests.push(request.url());
  });
  await button(page, "配置页面").click();
  await page.getByRole("combobox", { name: /切换客户端/ }).click();
  await page.getByRole("option", { name: /sing-box/ }).first().click();
  await button(page, "完整配置").click();
  await page.getByRole("radio", { name: "模板预览", checked: true }).waitFor();
  await button(page, "编辑").click();
  const dialog = page.getByRole("dialog");
  const editor = dialog.getByRole("textbox");
  const proxy = { type: "socks", tag: "Pasted", server: "node.example", server_port: 1080 };
  const doc = {
    outbounds: [proxy, { type: "selector", tag: "Imported", outbounds: ["Pasted"] }],
    route: { final: "Imported", rules: [], rule_set: [] },
  };
  await editor.fill(JSON.stringify(doc));
  await editor.press("Control+s");
  await button(dialog, "关闭提示").click();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("radio", { name: "完整配置", checked: true }).waitFor();
  await buttonContaining(page, "策略组").click();
  const cards = page.locator('article[data-sort-zone="groups"] [data-drag-handle]');
  await cards.filter({ hasText: /^Imported/ }).waitFor();
  assert.equal(await cards.filter({ hasText: /^Pasted/ }).count(), 0);
  await button(page, "完整配置").click();
  assert.deepEqual((await download(page, "下载")).outbounds, doc.outbounds);
  await button(page, "订阅发布").click();
  await button(page, "节点文件").click();
  await dialog.getByRole("radio", { name: "手动节点" }).click();
  assert.deepEqual(JSON.parse(await editor.inputValue()).outbounds, [proxy]);
  assert.deepEqual(requests, []);
});

test("combobox keeps focus, commits with Enter and closes on Tab or blur", async (t) => {
  const page = await workspace(t, 1280, 800, "en");
  await button(page, "Configure").click();
  const picker = page.getByRole("combobox", { name: /^Switch client/ });
  const list = page.getByRole("listbox");
  const expanded = page.getByRole("combobox", { name: /^Switch client/, expanded: true });
  await picker.click();
  await expanded.waitFor();
  await page.keyboard.press("Tab");
  await list.waitFor({ state: "hidden" });
  assert.ok(await button(page, "General").evaluate((el) => el === document.activeElement));
  await picker.press("Enter");
  await expanded.waitFor();
  await button(page, "General").focus();
  await list.waitFor({ state: "hidden" });
  await picker.press("Enter");
  await expanded.waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await list.waitFor({ state: "hidden" });
  assert.equal(await picker.innerText(), "sing-box");
  await picker.click();
  await page.getByRole("option", { name: /Clash/ }).click();
  assert.equal(await picker.innerText(), "Clash");
});

test("source alert is dismissible inside the dialog; full download includes the saved URL", async (t) => {
  const page = await workspace(t, 1280, 800);
  const dialog = page.getByRole("dialog");
  await button(page, "添加订阅").click();
  await button(dialog, "添加订阅").click();
  const alert = dialog.getByRole("alert");
  assert.match(await alert.innerText(), /请填写有效的订阅链接/);
  await button(alert, "关闭提示").click();
  await alert.waitFor({ state: "hidden" });
  const url = "https://test.example.invalid/synthetic";
  await dialog.getByRole("textbox", { name: "订阅名称" }).fill("Fixture");
  await dialog.getByRole("textbox", { name: "订阅链接" }).fill(url);
  await button(dialog, "添加订阅").click();
  await dialog.waitFor({ state: "hidden" });
  await button(page, "配置页面").click();
  await button(page, "完整配置").click();
  const file = await download(page, "下载");
  assert.ok(Object.values(file["proxy-providers"]).some((provider) => provider.url === url));
});

test("opening a source editor retires Undo from the previous workspace action", async (t) => {
  const page = await workspace(t, 1280, 800, "en");
  const dialog = page.getByRole("dialog");
  for (const name of ["First", "Second"]) {
    await button(page, "Add Subscription").click();
    await dialog.getByRole("textbox", { name: "Subscription Name" }).fill(name);
    await dialog.getByRole("textbox", { name: "Subscription URL" }).fill("https://test.example.invalid/" + name);
    await button(dialog, "Add Subscription").click();
    await dialog.waitFor({ state: "hidden" });
  }
  await page.keyboard.press("Control+z");
  const undo = button(page.getByRole("status"), "Undo");
  await undo.waitFor();
  await button(page, "Edit First").click();
  await dialog.waitFor();
  await undo.waitFor({ state: "hidden", timeout: 1500 });
  assert.equal(
    await dialog.getByRole("textbox", { name: "Subscription URL" }).inputValue(),
    "https://test.example.invalid/First",
  );
});

test("Tab from Download reveals the editor below a wrapped preview toolbar", async (t) => {
  const page = await workspace(t, 568, 320, "en");
  await button(page, "Configure").click();
  await button(page, "Full Config").click();
  const editor = page.getByRole("main").getByRole("textbox", { name: "YAML config editor" });
  const downloadButton = button(page, "Download");
  await hittable(downloadButton);
  await downloadButton.press("Tab");
  await hittable(editor);
  assert.ok(await editor.evaluate((el) => el === document.activeElement));
  assert.ok((await editor.boundingBox()).height >= 64);
});

test("a completion in a modal editor accepts a click without losing focus", async (t) => {
  const page = await workspace(t, 1280, 800, "en");
  await button(page, "Configure").click();
  await button(page, "Full Config").click();
  await button(page, "Edit").click();
  const dialog = page.getByRole("dialog");
  const editor = dialog.getByRole("textbox");
  await editor.fill("log-lev");
  await editor.press("Control+Space");
  const option = dialog.getByRole("option", { name: /log-level/ });
  await hittable(option);
  await option.click();
  assert.match(await editor.inputValue(), /^log-level:/);
  assert.ok(await editor.evaluate((el) => el === document.activeElement));
});

for (const locale of ["zh-CN", "en"]) {
  const en = locale === "en";
  test(locale + ": 375px target labels and settings controls fit, even with a long backend", async (t) => {
    const page = await workspace(t, 375, 812, locale);
    for (const name of ["Quantumult X", "Shadowrocket"]) {
      const card = button(page, name);
      assert.ok((await card.boundingBox()).width > 150);
      assert.ok(await card.getByText(name).evaluate((el) => el.scrollWidth <= el.clientWidth));
    }
    await button(page, en ? /^Publishing backend:/ : /^发布后端：/).click();
    await page.getByRole("menuitem", { name: en ? "Manage Backends" : "管理后端" }).click();
    const add = button(page, en ? "Add Backend" : "添加后端");
    await hittable(add);
    const main = page.getByRole("main");
    assert.ok(await main.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await add.click();
    const dialog = page.getByRole("dialog");
    const save = button(dialog, en ? "Save & Use" : "保存并使用");
    await save.click();
    const dismiss = button(dialog, en ? "Dismiss notification" : "关闭提示");
    await dismiss.click();
    await dismiss.waitFor({ state: "hidden" });
    await dialog.getByRole("textbox", { name: en ? "API URL" : "API 地址" }).fill(backend);
    await save.click();
    await dialog.waitFor({ state: "hidden" });
    await main.getByText(backend, { exact: true }).waitFor();
    assert.ok(await main.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await hittable(button(page, en ? "Edit backend" : "编辑后端"));
  });

  test(locale + ": narrow preview actions fit, saved editor changes survive reload and download", async (t) => {
    const page = await workspace(t, 375, 812, locale);
    await button(page, en ? "Configure" : "配置页面").click();
    await button(page, en ? "Full Config" : "完整配置").click();
    const edit = button(page, en ? "Edit" : "编辑");
    const file = en ? "Download" : "下载";
    await edit.waitFor();
    for (const [width, height] of [[414, 896], [375, 812], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await hittable(edit);
      await hittable(button(page, en ? "Copy" : "复制"));
      await hittable(button(page, file));
    }
    await edit.click();
    const dialog = page.getByRole("dialog");
    const editor = dialog.getByRole("textbox");
    const before = await editor.inputValue();
    await editor.press("Control+Home");
    await editor.press("Tab");
    assert.equal(await editor.inputValue(), "  " + before);
    await editor.press("Control+m");
    await editor.press("Tab");
    assert.ok(await editor.evaluate((el) => el !== document.activeElement));
    assert.match(before, /^log-level: info$/m);
    await editor.fill(before.replace(/^log-level: info$/m, "log-level: debug"));
    await editor.press("Control+s");
    await button(dialog, en ? "Dismiss notification" : "关闭提示").click();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.reload();
    const config = await download(page, file);
    assert.equal(config["log-level"], "debug");
    assert.ok(config.rules.length > 0);
  });
}

test("manage actions focus their settings headings on cold and warm routes", async (t) => {
  const page = await workspace(t, 1280, 800);
  for (const [picker, action, target] of [
    [/^配置模板：/, "管理模板", "配置列表"],
    [/^发布后端：/, "管理后端", "发布后端"],
    [/^当前模板：/, "管理全部模板", "配置列表"],
  ]) {
    await button(page, picker).click();
    await page.getByRole("menuitem", { name: action }).click();
    const heading = page.getByRole("heading", { name: target, exact: true });
    await hittable(heading);
    assert.ok(await heading.evaluate((el) => el === document.activeElement));
    await button(page, target === "配置列表" ? "订阅发布" : "配置页面").click();
  }
});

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
  await button(dialog, "关闭提示").click();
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
    await button(dialog, "关闭提示").click();
    const file = await download(page, "导出");
    assert.equal(file.proxies[0].name, "[北岸]香港 01!");
    assert.equal(file.proxies[0].port, port);
  }
});

test("DNS resolvers use one expandable sortable list with a per-entry resolver selector", async (t) => {
  const page = await workspace(t, 1200, 900);
  await button(page, "配置页面").click();
  await button(page, "DNS").click();
  await page.getByRole("tab", { name: "解析器" }).click();
  const add = button(page, "添加 DNS 解析器");
  await add.waitFor();
  assert.equal(await add.count(), 1);
  const cards = page.locator('article[data-sort-zone="dns.resolvers"]');
  const row = (address) => cards.filter({ hasText: address });
  const editor = page.getByRole("textbox", { name: "解析器地址" });
  const selector = page.getByRole("combobox", { name: "解析器类型" });
  const direct = "https://one.example/dns-query";
  const other = "https://two.example/dns-query";
  const last = "https://three.example/dns-query";
  await add.click();
  await selector.click();
  assert.deepEqual(await page.getByRole("option").allTextContents(), [
    "nameserver", "proxy-server-nameserver", "default-nameserver", "direct-nameserver", "fallback",
  ]);
  await page.getByRole("option", { name: "direct-nameserver", exact: true }).click();
  await editor.fill("temporary");
  await editor.clear();
  assert.ok(await editor.evaluate((el) => document.activeElement === el));
  await editor.fill(direct);
  await editor.blur();
  const badge = row(direct).locator(".subgraft-target-badge");
  assert.equal(await badge.innerText(), "direct-nameserver");
  const badgeGeometry = await badge.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const ink = el.firstElementChild.getBoundingClientRect();
    const style = getComputedStyle(el);
    return { box, ink, fontSize: style.fontSize, lineHeight: style.lineHeight };
  });
  assert.equal(badgeGeometry.fontSize, "12px");
  assert.ok(Math.abs(
    (badgeGeometry.ink.top + badgeGeometry.ink.bottom) / 2 -
    (badgeGeometry.box.top + badgeGeometry.box.bottom) / 2,
  ) < 1.5);
  assert.ok(badgeGeometry.ink.bottom <= badgeGeometry.box.bottom);
  await row(direct).getByRole("switch").click();
  await selector.click();
  await page.getByRole("option", { name: "fallback", exact: true }).click();
  await page.getByRole("switch", { name: /启用 GeoIP/ }).waitFor();
  assert.equal(await row(direct).getByRole("switch").getAttribute("aria-checked"), "false");
  await selector.click();
  await page.getByRole("option", { name: "direct-nameserver", exact: true }).click();
  await row(direct).getByRole("switch").click();
  await row(direct).locator("[data-drag-handle]").click();
  await editor.waitFor({ state: "hidden" });
  for (const value of [other, last]) {
    await add.click();
    await editor.fill(value);
    await row(value).locator("[data-drag-handle]").click();
    await editor.waitFor({ state: "hidden" });
  }
  const from = await row(last).locator("[data-drag-handle]").boundingBox();
  const to = await row(direct).boundingBox();
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, to.y + to.height - 2, { steps: 15 });
  await page.mouse.up();
  const names = () => cards.locator("[data-drag-handle] .font-semibold").allTextContents();
  await cards.nth(2).getByText(last, { exact: true }).waitFor();
  assert.deepEqual((await names()).slice(0, 3), [other, direct, last]);
  await page.reload();
  await cards.first().waitFor();
  assert.deepEqual((await names()).slice(0, 3), [other, direct, last]);
  await button(page, "查看本部分配置").click();
  const dialog = page.getByRole("dialog");
  const { dns } = parse(await dialog.getByRole("textbox").inputValue());
  assert.deepEqual(dns.nameserver.slice(0, 2), [other, last]);
  assert.ok(dns["direct-nameserver"].includes(direct));
  await page.keyboard.press("Escape");
  await button(row(direct), "删除 DNS 解析器").click();
  await row(direct).waitFor({ state: "detached" });
  await page.getByRole("tab", { name: "解析策略" }).click();
  await button(page, "添加节点域名策略").waitFor();
  await button(page, "添加域名解析策略").waitFor();
});

async function resizeWorkspace(page, width, height) {
  await page.setViewportSize({ width, height });
  // Let the responsive sidebar and main column settle before comparing coordinates.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function sameRow(left, right) {
  await left.waitFor();
  await right.waitFor();
  await left.evaluate(async (el) => {
    for (let node = el; node; node = node.parentElement) {
      await Promise.allSettled(node.getAnimations().map((a) => a.finished));
    }
  });
  const a = await left.boundingBox();
  const b = await right.boundingBox();
  assert.ok(a.x + a.width <= b.x);
  assert.ok(Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 2, JSON.stringify({ a, b }));
}

async function separateRows(...controls) {
  let previous;
  for (const control of controls) {
    await control.waitFor();
    const box = await control.boundingBox();
    if (previous) {
      assert.ok(box.y >= previous.y + previous.height, String(control));
      assert.ok(Math.abs(box.x + box.width - previous.x - previous.width) < 2, String(control));
    }
    previous = box;
  }
}

async function addSnippet(page, zone, file) {
  const row = page.locator(`[data-sort-add][data-sort-zone="${zone}"]`);
  const trigger = button(row, "自定义或导入片段");
  await sameRow(row.locator("[data-drag-handle]"), trigger);
  await trigger.click();
  const custom = row.getByRole("menuitem", { name: "自定义配置片段" });
  const fromFile = row.getByRole("menuitem", { name: /从文件导入片段/ });
  await custom.waitFor();
  await fromFile.waitFor();
  if (file) {
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), fromFile.click()]);
    assert.equal(await chooser.element().getAttribute("accept"), file.accept);
    await chooser.setFiles({ name: file.name, mimeType: "text/plain", buffer: Buffer.from(file.text) });
  } else {
    await custom.click();
  }
  await row.getByRole("menu").waitFor({ state: "hidden" });
}

test("add rows import DNS snippets and keep local, remote and inline snippets in their own lists", async (t) => {
  const page = await workspace(t, 1280, 920);
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const card = (zone) => page.locator(`article[data-sort-zone="${zone}"]`).first();
  await button(page, "配置页面").click();
  await button(page, "DNS").click();
  await tab("解析器").click();
  const yaml = "dns:\n  cache-algorithm: arc";
  await addSnippet(page, "dns.resolvers", { name: "dns.yml", accept: ".yaml,.yml,.txt", text: yaml });
  const dns = card("extensions:dns");
  await dns.locator("[data-drag-handle]").click();
  assert.equal(await dns.locator("textarea").inputValue(), yaml);
  await button(page, "查看本部分配置").click();
  const preview = page.getByRole("dialog").getByRole("textbox");
  assert.equal(parse(await preview.inputValue()).dns["cache-algorithm"], "arc");
  await page.keyboard.press("Escape");
  await tab("解析策略").click();
  for (const zone of ["dns.policies", "dns.proxyPolicies"]) {
    await addSnippet(page, zone);
  }
  assert.equal(await page.locator('article[data-sort-zone="extensions:dns"]').count(), 3);
  await buttonContaining(page, "策略组").click();
  await addSnippet(page, "groups");
  await card("extensions-local:groups").waitFor();
  await tab("远程代理").click();
  await addSnippet(page, "subscriptions");
  await card("extensions-remote:groups").waitFor();
  assert.equal(await card("extensions-local:groups").count(), 0);
  await tab("策略组").click();
  await card("extensions-local:groups").waitFor();
  assert.equal(await card("extensions-remote:groups").count(), 0);
  await buttonContaining(page, "规则编排").click();
  await tab("在线规则集").click();
  await addSnippet(page, "ruleSources");
  await card("extensions-remote:rules").waitFor();
  await tab("规则编排").click();
  await addSnippet(page, "rules");
  await card("rules").getByText("自定义配置", { exact: true }).waitFor();
});

test("snippet actions work on listener, outbound, DNS and MITM add rows across clients", async (t) => {
  const page = await workspace(t, 1280, 920);
  const tab = (name) => page.getByRole("tab", { name }).click();
  const selectClient = async (name) => {
    await page.getByRole("combobox", { name: /切换客户端/ }).click();
    await page.getByRole("option", { name }).first().click();
  };
  const insert = async (zone, target = zone, file) => {
    await page.locator(`[data-sort-add][data-sort-zone="${zone}"]`).waitFor();
    const cards = page.locator(`article[data-sort-zone="${target}"]`);
    const count = await cards.count();
    await addSnippet(page, zone, file);
    await cards.nth(count).waitFor();
    assert.equal(await cards.count(), count + 1);
  };
  await button(page, "配置页面").click();
  await button(page, "入站").click();
  await tab("多入站监听");
  await insert("listeners");

  await selectClient("sing-box");
  await insert("inbounds");
  await buttonContaining(page, "策略组").click();
  const outbound = '{"type":"direct","tag":"direct-test"}';
  await insert("groups", "groups", { name: "out.json", accept: ".json,.txt", text: outbound });
  const firstGroup = page.locator('article[data-sort-zone="groups"]').first();
  await firstGroup.locator("[data-drag-handle]").click();
  assert.equal(await firstGroup.locator("textarea").inputValue(), outbound);
  await button(page, "DNS").click();
  await tab("DNS 服务器");
  await insert("dns.servers", "extensions:dns");
  await tab("DNS 规则");
  await insert("dns.rules");

  await selectClient("Xray");
  await tab("DNS 服务器");
  await insert("dns.servers", "extensions:dns");
  await buttonContaining(page, "代理出站").click();
  await insert("nodes", "extensions:groups");
  await tab("负载均衡");
  await insert("balancers", "extensions:groups");
  await button(page, "入站").click();
  await insert("extraInbounds");

  await selectClient("Loon");
  await button(page, "DNS").click();
  await insert("dns.textServers:dns.servers", "extensions:dns");
  await buttonContaining(page, "MITM 与重写").click();
  await insert("mitm.local");
  await tab("远程模块");
  await insert("mitm.remote", "mitm.remote", {
    name: "module.plugin", accept: ".conf,.txt,.plugin,.sgmodule,.snippet", text: "[Plugin]\nhttps://example.org/example.plugin",
  });
  await tab("主机名");
  await insert("mitm.hostnames", "mitm.local");
});

test("Mihomo keeps node regexes paired even when the group fields stack", async (t) => {
  const page = await workspace(t, 1280, 920);
  await button(page, "配置页面").click();
  await buttonContaining(page, "策略组").click();
  await page.locator('article[data-sort-zone="groups"] [data-drag-handle]').first().click();
  const input = (name) => page.getByRole("textbox", { name });
  const name = input("策略组名称");
  const type = page.getByRole("radiogroup", { name: "组类型" });
  const include = input("节点名包含正则");
  const exclude = input("节点名排除正则");
  for (const width of [1280, 800, 375]) {
    await resizeWorkspace(page, width, 920);
    await sameRow(include, exclude);
    assert.ok(Math.abs((await include.boundingBox()).width - (await exclude.boundingBox()).width) < 2);
    if (width === 375) {
      assert.ok((await type.boundingBox()).y > (await name.boundingBox()).y);
    } else {
      await sameRow(name, type);
      await sameRow(page.getByText("策略组名称", { exact: true }), page.getByText("组类型", { exact: true }));
      await sameRow(type.getByRole("radio").first(), type.getByRole("radio").last());
    }
    assert.ok(await page.getByRole("main").evaluate(el => el.scrollWidth <= el.clientWidth));
  }
});

test("Mihomo inbound, CORS, health checks and provider override rows", async (t) => {
  const page = await workspace(t, 1280, 920);
  await addClashSource(page);
  await button(page, "配置页面").click();
  await button(page, "入站").click();
  const input = (name) => page.getByRole("textbox", { name });
  const number = (name) => page.getByRole("spinbutton", { name });
  const segment = (name) => page.getByRole("radiogroup", { name });
  await sameRow(number(/Mixed 端口/), input(/监听地址/).first());
  const lan = await page.getByRole("switch", { name: /允许局域网连接/ }).boundingBox();
  assert.ok(lan.y > (await input(/监听地址/).first().boundingBox()).y);
  assert.ok(lan.y < (await number(/HTTP 端口/).boundingBox()).y);
  await button(page, "面板与 API").click();
  await sameRow(input(/^监听地址/), page.getByLabel("面板 Token", { exact: true }));
  await sameRow(input(/面板目录/), input(/面板下载地址/));
  await sameRow(input(/面板子目录名/), input(/TLS 监听地址/));
  await sameRow(input(/Unix Socket/), input(/外部 DoH/));
  const cors = await page.getByRole("switch", { name: /允许私网 CORS/ }).boundingBox();
  assert.ok(cors.y > (await input(/外部 DoH/).boundingBox()).y);
  assert.ok(cors.y < (await input(/CORS 允许来源/).boundingBox()).y);
  await buttonContaining(page, "策略组").click();
  await page.getByRole("tab", { name: "远程代理" }).click();
  await buttonContaining(page, "北岸").click();
  const health = button(page, "健康检查");
  await health.click();
  await page.getByRole("switch", { name: /启用健康检查/ }).waitFor();
  await sameRow(input(/测速 URL/), number(/测速间隔/));
  await health.click();
  assert.equal(await health.getAttribute("aria-expanded"), "false");
  await page.waitForFunction(() => {
    const el = document.querySelector('input[aria-label*="测速 URL"]');
    return el.closest("[inert]") && el.closest(".subgraft-collapse").clientHeight === 0;
  }, undefined, { timeout: 2000 });
  await buttonContaining(page, "节点覆写").click();
  await sameRow(input(/前置代理/), input(/出口网卡/));
  await sameRow(input(/排除协议类型/), number(/路由标记/));
  await sameRow(segment(/节点名处理/), segment(/UDP 转发/));
  await sameRow(segment(/TCP Fast Open/), segment(/多路径 TCP/));
  await sameRow(segment(/跳过证书验证/), segment(/UDP over TCP/));
  assert.ok(await segment(/节点名处理/).getByRole("radio", { name: "重复节点" }).isDisabled());
  await segment(/节点名处理/).getByRole("radio", { name: "开启" }).click();
  await sameRow(input(/节点名前缀/), input(/节点名后缀/));
});

test("Xray shows native matches and aligned routing controls, sing-box separates defaults", async (t) => {
  const page = await workspace(t, 1280, 920);
  await button(page, "配置页面").click();
  const switchClient = async (name) => {
    await page.getByRole("combobox", { name: /切换客户端/ }).click();
    await page.getByRole("option", { name }).first().click();
  };
  await switchClient("Xray");
  await buttonContaining(page, "规则编排").click();
  await sameRow(page.getByRole("combobox", { name: /分流出站/ }), page.getByRole("radiogroup", { name: /域名策略/ }));
  const headers = page.locator('article[data-sort-zone="rules"] [data-drag-handle]');
  await headers.first().waitFor();
  const titles = await headers.allTextContents();
  assert.match(titles.join(" "), /private/);
  assert.doesNotMatch(titles.join(" "), /\p{Script=Han}/u);
  await switchClient("sing-box");
  const tabs = page.getByRole("tablist", { name: "规则配置" });
  await tabs.waitFor();
  assert.deepEqual(await tabs.getByRole("tab").allTextContents(), ["默认设置", "规则编排", "在线规则集"]);
  await page.getByRole("textbox", { name: /默认出站网卡/ }).waitFor();
  await tabs.getByRole("tab", { name: "规则编排" }).click();
  await headers.first().waitFor();
  await tabs.getByRole("tab", { name: "在线规则集" }).click();
  await buttonContaining(page, "从仓库添加").waitFor();
});

test("configuration keys are opt-in and shared across languages", async (t) => {
  const page = await workspace(t, 1200, 850);
  await button(page, "配置页面").click();
  await button(page, "DNS").click();
  await page.getByText("监听地址", { exact: true }).waitFor();
  assert.equal(await page.getByText("listen", { exact: true }).count(), 0);
  await button(page, "设置").click();
  await page.getByRole("switch", { name: "显示配置字段名" }).click();
  await button(page, "配置页面").click();
  await page.getByText("listen", { exact: true }).waitFor();
  await button(page, "Switch to English").click();
  await page.getByText("Listen Address", { exact: true }).waitFor();
  await page.reload();
  await page.getByText("listen", { exact: true }).waitFor();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole("tab", { name: "Resolvers" }).click();
  await page.getByText("proxy-server-nameserver", { exact: true }).first().waitFor();
  assert.ok(await page.getByRole("main").evaluate(el => el.scrollWidth <= el.clientWidth));
});

test("Mihomo keeps native DNS options in both languages and aligns expanded fields", async (t) => {
  const page = await workspace(t, 1200, 850);
  await button(page, "配置页面").click();
  await button(page, "DNS").click();
  const address = page.getByRole("textbox", { name: /监听地址|Listen Address/ });
  const mode = page.getByRole("radiogroup", { name: /过滤模式|Filter Mode/ });
  const labels = () => mode.getByRole("radio").allTextContents();
  await sameRow(page.getByText("监听地址", { exact: true }), address);
  const direct = page.getByRole("switch", { name: /直连解析器遵循解析策略/ });
  const respect = page.getByRole("switch", { name: /遵循路由规则/ });
  assert.ok((await direct.boundingBox()).y > (await respect.boundingBox()).y);
  await page.getByRole("tab", { name: "Hosts 与缓存" }).click();
  await mode.waitFor();
  assert.deepEqual(await labels(), ["blacklist", "whitelist", "rule"]);
  await mode.getByRole("radio", { name: "whitelist" }).click();
  await page.getByRole("heading", { name: "Hosts", exact: true }).waitFor();
  const hosts = page.getByRole("textbox", { name: /域名映射/ });
  await hosts.waitFor();
  await page.setViewportSize({ width: 375, height: 812 });
  const leftInset = (field) => field.evaluate((el) =>
    el.getBoundingClientRect().left - el.closest("section").getBoundingClientRect().left,
  );
  const mobileX = await leftInset(hosts);
  await page.getByRole("tab", { name: "常规", exact: true }).click();
  await address.waitFor();
  assert.equal(await leftInset(address), mobileX);
  assert.ok(await page.getByRole("main").evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.getByRole("tab", { name: "Hosts 与缓存" }).click();
  await button(page, "Switch to English").click();
  await page.getByText("Filter Mode", { exact: true }).waitFor();
  assert.deepEqual(await labels(), ["blacklist", "whitelist", "rule"]);
  assert.equal(await mode.getByRole("radio", { name: "whitelist" }).getAttribute("aria-checked"), "true");
});

test("Mihomo sections and sing-box TUN fields stay aligned", async (t) => {
  const page = await workspace(t, 1280, 920);
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const input = (name) => page.getByRole("textbox", { name });
  await button(page, "配置页面").click();
  await tab("网络连接").click();
  await input(/全局 User-Agent/).waitFor();
  const number = (name) => page.getByRole("spinbutton", { name });
  const label = (text) => page.getByText(text, { exact: true });
  await sameRow(number(/空闲触发/), number(/探测间隔/));
  assert.equal(await button(page, "TCP Keep-Alive").count(), 0);
  await tab("域名嗅探").click();
  const ports = ["HTTP", "TLS", "QUIC"].map(protocol => `${protocol} 嗅探端口`);
  for (const width of [375, 1280]) {
    await resizeWorkspace(page, width, 920);
    for (const port of ports) await sameRow(label(port), input(port));
    await separateRows(...ports.map(input));
  }
  await sameRow(input(/强制嗅探域名/), input(/跳过嗅探域名/));
  await separateRows(input(/TLS 嗅探端口/), input(/QUIC 嗅探端口/), input(/跳过嗅探域名/));
  await tab("Geo 与时间").click();
  await sameRow(input("GeoIP URL"), input("GeoSite URL"));
  await sameRow(input("MMDB URL"), input("ASN URL"));
  assert.equal(await button(page, "Geo 数据库地址").count(), 0);
  await button(page, "入站").click();
  await page.getByRole("heading", { name: "入站", exact: true, level: 1 }).waitFor();
  await sameRow(number(/Redir 端口/), number(/TProxy 端口/));
  assert.equal(await label("特殊端口与访问控制").count(), 0);
  await tab("TUN").click();
  await page.getByRole("switch", { name: /启用 TUN/ }).waitFor();
  const stack = page.getByRole("radiogroup", { name: /协议栈/ });
  const checkTun = async () => {
    await sameRow(label("设备名称"), input(/设备名称/));
    await sameRow(label("MTU"), number("MTU"));
    await sameRow(label("协议栈"), stack);
    await separateRows(input(/设备名称/), number("MTU"), stack);
  };
  await checkTun();
  await sameRow(input(/IPv4 网卡地址/), input(/IPv6 网卡地址/));
  assert.equal(await label("网卡与性能").count(), 0);
  await page.setViewportSize({ width: 375, height: 812 });
  await checkTun();
  await page.setViewportSize({ width: 1280, height: 920 });
  await tab("多入站监听").click();
  await button(page, "在此添加监听入站").waitFor();
  await buttonContaining(page, "规则编排").click();
  await tab("在线规则集").click();
  await page.locator('article[data-sort-zone="ruleSources"] [data-drag-handle]').first().click();
  await sameRow(input(/规则集名称/), page.getByRole("combobox", { name: /拉取代理/ }));
  await sameRow(page.getByText("规则类型", { exact: true }), page.getByRole("radiogroup", { name: /规则类型/ }));
  await page.getByRole("combobox", { name: /切换客户端/ }).click();
  await page.getByRole("option", { name: /sing-box/ }).first().click();
  await button(page, "入站").click();
  await page.locator('article[data-sort-zone="inbounds"] [data-drag-handle]').filter({ hasText: /tun/i }).first().click();
  await sameRow(input(/UDP 超时/), page.getByRole("radiogroup", { name: /DNS 模式/ }));
  await sameRow(input(/网卡地址/), input(/仅代理路由网段/));
  await sameRow(input(/排除路由网段/), input(/排除路由规则集/));
  const switches = await page.getByRole("switch", { name: /自动路由|严格路由|自动重定向|UDP 映射/ }).evaluateAll(
    els => els.map(el => el.getBoundingClientRect().y),
  );
  assert.equal(new Set(switches).size, 4);
  await button(page, "面板与 API").click();
  await page.getByRole("switch", { name: "启用官方面板" }).click();
  await input(/服务标签/).waitFor();
  const dashboard = page.locator("section").filter({ has: page.getByRole("heading", { name: /sing-box 官方面板/ }) }).last();
  await button(dashboard, "生成").click();
  assert.equal((await dashboard.locator('input[type="password"]').inputValue()).length, 48);
  await page.getByRole("switch", { name: /启用 Dashboard 页面/ }).click();
  assert.equal(await input(/服务标签/).inputValue(), "subgraft-dashboard");
  assert.equal(await input(/^下载地址/).count(), 0);
});
