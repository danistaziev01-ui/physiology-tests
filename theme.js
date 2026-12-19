(() => {
  let dark = matchMedia("(prefers-color-scheme: dark)").matches;
  try {
    const saved = localStorage.getItem("stomat-theme");
    if (saved) dark = saved === "dark";
  } catch {}
  function apply() {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#161825" : "#f8f7f5");
    const toggle = document.querySelector("#theme");
    if (toggle) toggle.textContent = dark ? "☀ Светлая тема" : "☾ Тёмная тема";
  }
  apply();
  document.addEventListener("DOMContentLoaded", () => {
    apply();
    document.querySelector("#theme").onclick = () => {
      dark = !dark;
      apply();
      try { localStorage.setItem("stomat-theme", document.documentElement.dataset.theme); } catch {}
    };
  });
})();
