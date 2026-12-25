async function refresh() {
  const st = await chrome.runtime.sendMessage({ type: "popup_status" }).catch(() => null);
  const badge = document.getElementById("badge");
  if (st?.wsConnected) {
    badge.textContent = "Connected";
    badge.className = "badge ok";
  } else {
    badge.textContent = "Disconnected";
    badge.className = "badge off";
  }
  const input = document.getElementById("profile");
  if (input && document.activeElement !== input) {
    input.value = st?.profile || "personal";
  }
  document.getElementById("owned").textContent = String(st?.ownedCount ?? 0);
}

document.getElementById("save").addEventListener("click", async () => {
  const profile = String(document.getElementById("profile").value || "personal").trim().toLowerCase();
  await chrome.runtime.sendMessage({ type: "popup_set_profile", profile }).catch(() => {});
  setTimeout(refresh, 250);
});

refresh();
