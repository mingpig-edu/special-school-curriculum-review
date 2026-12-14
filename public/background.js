// No persistent access to web pages. A toolbar click grants temporary access to this tab.
const root = chrome.runtime.getURL("index.html");
const gemini = (url) =>
  /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app(?:[/?#]|$)/.test(url || "");
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "return",
      title: "交回特校課審通 · 選取的回覆",
      contexts: ["selection"],
      documentUrlPatterns: ["https://gemini.google.com/*"],
    });
    chrome.contextMenus.create({
      id: "workspace",
      title: "開啟教師工作台",
      contexts: ["action"],
    });
  });
});
chrome.action.onClicked.addListener((tab) => {
  if (!gemini(tab.url) || !chrome.sidePanel?.open) {
    chrome.tabs.create({ url: root });
    return;
  }
  chrome.action.setBadgeText({ tabId: tab.id, text: "" });
  chrome.sidePanel
    .open({ tabId: tab.id })
    .catch(() => chrome.tabs.create({ url: root }));
  chrome.storage.session.set({
    bound: { tab: tab.id, url: tab.url, until: Date.now() + 15 * 60000 },
  });
});
chrome.contextMenus.onClicked.addListener(async (e, tab) => {
  if (e.menuItemId === "workspace") {
    await chrome.tabs.create({ url: root });
    return;
  }
  if (e.menuItemId !== "return" || !gemini(e.pageUrl) || !e.selectionText)
    return;
  const { link } = await chrome.storage.session.get("link");
  if (!link || link.until < Date.now() || link.tab !== tab.id) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    await chrome.action.setTitle({
      tabId: tab.id,
      title: "未連接這個工作。請返回特校課審通貼上本次回覆。",
    });
    return;
  }
  await deliver(link, e.selectionText);
});
async function deliver(link, text) {
  if (!text || text.length > 1000000) throw Error("請重新選擇完整回覆。");
  const reply = { ...link, text };
  await chrome.storage.session.set({ reply });
  const target = root + "?case=" + link.id + "&batch=" + link.index;
  try {
    const t = await chrome.tabs.get(link.owner);
    if (!t.url?.startsWith(root)) throw Error();
    await chrome.tabs.update(link.owner, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
    const a = await chrome.runtime.sendMessage({
      kind: "reply",
      owner: link.owner,
    });
    if (a?.ok) return;
  } catch {}
  await chrome.tabs.create({ url: target });
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (
    sender.id !== chrome.runtime.id ||
    !sender.url?.startsWith(root) ||
    message.kind !== "deliver"
  )
    return;
  chrome.storage.session
    .get("link")
    .then(({ link }) => {
      if (
        !link ||
        link.job !== message.job ||
        link.index !== message.index ||
        link.until < Date.now()
      )
        throw Error("工作已失效，請於特校課審通貼上回覆。");
      return deliver(link, message.text);
    })
    .then(
      () => respond({ ok: true }),
      (e) => respond({ error: e.message }),
    );
  return true;
});
chrome.tabs.onRemoved.addListener(async (id) => {
  const { bound } = await chrome.storage.session.get("bound");
  if (bound?.tab === id) await chrome.storage.session.remove("bound");
});
