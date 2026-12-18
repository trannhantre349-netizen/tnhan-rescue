try {
  if (localStorage.getItem("tnhan-theme") === "light") {
    document.documentElement.dataset.theme = "light";
  }
} catch (e) {}
