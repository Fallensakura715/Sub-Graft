import { REPOS, inferBehavior } from "../shared/model/clients.js";

const TREE_TTL_MS = 300000;
const MAX_TREES = 100;
const trees = new Map();
const pendingTrees = new Map();

function getCachedTree(key) {
  const entry = trees.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at >= TREE_TTL_MS) {
    trees.delete(key);
    return null;
  }
  trees.delete(key);
  trees.set(key, entry);
  return entry.data;
}

function setCachedTree(key, data) {
  const now = Date.now();
  for (const [k, v] of trees) {
    if (now - v.at >= TREE_TTL_MS) trees.delete(k);
  }
  trees.delete(key);
  trees.set(key, { at: now, data });
  while (trees.size > MAX_TREES) {
    trees.delete(trees.keys().next().value);
  }
}

async function tree(repo, ref, githubToken) {
  const key = repo.id + ":" + ref;
  const cached = getCachedTree(key);
  if (cached) return cached;
  const inflight = pendingTrees.get(key);
  if (inflight) return inflight;
  const promise = (async () => {
    const token = String(
      githubToken || (typeof process !== "undefined" ? process.env?.GITHUB_TOKEN : "") || "",
    ).trim();
    const response = await fetch(
      "https://api.github.com/repos/" +
        repo.owner +
        "/" +
        repo.repo +
        "/git/trees/" +
        ref,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "SubGraft",
          ...(token && { Authorization: "Bearer " + token }),
        },
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!response.ok) {
      throw Error(
        response.status === 403
          ? "GitHub API 请求额度已用完，请稍后重试。"
          : "GitHub 返回 HTTP " + response.status,
      );
    }
    const data = await response.json();
    if (!Array.isArray(data?.tree)) {
      throw Error("GitHub 返回了无效的目录结构");
    }
    if (data.truncated) {
      throw Error("这个目录的文件树被 GitHub 截断，请选择更小的目录。");
    }
    setCachedTree(key, data);
    return data;
  })().finally(() => {
    if (pendingTrees.get(key) === promise) pendingTrees.delete(key);
  });
  pendingTrees.set(key, promise);
  return promise;
}

export async function listRepository(id, requestedFolder, { githubToken } = {}) {
  const repo = REPOS.find((r) => r.id === id);
  if (!repo) throw Error("未知规则仓库");
  const rawFolder =
    requestedFolder ??
    (["meta", "sing"].includes(id)
      ? "geo/geosite"
      : repo.prefix.replace(/\/$/, ""));
  if (typeof rawFolder !== "string" || rawFolder.startsWith("/") || rawFolder.includes("\\")) {
    throw Error("目录不在指定仓库范围内");
  }
  const folder = rawFolder.replace(/\/+$/, "");
  if (
    (folder !== "" &&
      folder.split("/").some((part) => !part || part === ".." || part === ".")) ||
    (repo.prefix &&
      folder !== repo.prefix.slice(0, -1) &&
      !folder.startsWith(repo.prefix))
  ) {
    throw Error("目录不在指定仓库范围内");
  }
  let current = await tree(repo, repo.branch, githubToken);
  for (const part of folder.split("/").filter(Boolean)) {
    const item = current.tree.find((x) => x.type === "tree" && x.path === part);
    if (!item) throw Error("仓库中不存在该目录：" + folder);
    current = await tree(repo, item.sha, githubToken);
  }
  const prefix = folder ? folder + "/" : "";
  const files = current.tree
    .filter(
      (x) =>
        x.type === "blob" && /\.(mrs|srs|list|json|ya?ml|txt)$/i.test(x.path),
    )
    .map((x) => {
      const full = prefix + x.path;
      return {
        path: full,
        name: x.path,
        ext: x.path.split(".").at(-1).toLowerCase(),
        size: x.size || 0,
        repo: id,
        behavior: inferBehavior(full),
        url:
          "https://raw.githubusercontent.com/" +
          repo.owner +
          "/" +
          repo.repo +
          "/" +
          repo.branch +
          "/" +
          full.split("/").map(encodeURIComponent).join("/"),
      };
    });
  const folders = current.tree
    .filter((x) => x.type === "tree")
    .map((x) => ({ name: x.path, path: prefix + x.path }));
  return { repo, folder, folders, files, fetchedAt: new Date().toISOString() };
}