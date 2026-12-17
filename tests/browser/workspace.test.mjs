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
