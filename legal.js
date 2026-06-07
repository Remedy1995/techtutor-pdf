fetch("/api/public-config")
  .then((response) => response.json())
  .then((payload) => {
    document.querySelectorAll("[data-legal]").forEach((element) => {
      const value = payload.legal?.[element.dataset.legal];
      if (value) element.textContent = value;
    });
  })
  .catch(() => {});
