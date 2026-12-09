(() => {
  const openButton = document.getElementById("open-delete-dialog");
  const dialog = document.getElementById("delete-dialog");
  const form = dialog?.querySelector("form");
  const passwordInput = document.getElementById("admin-password");
  const cancelButton = document.getElementById("cancel-delete");
  const confirmButton = document.getElementById("confirm-delete");
  const errorMessage = document.getElementById("delete-error");

  if (!openButton || !dialog || !form || !passwordInput || !cancelButton || !confirmButton || !errorMessage) {
    return;
  }

  const showError = (message) => {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
    passwordInput.value = "";
    passwordInput.focus();
  };

  openButton.addEventListener("click", () => {
    errorMessage.hidden = true;
    errorMessage.textContent = "";
    passwordInput.value = "";
    dialog.showModal();
    passwordInput.focus();
  });

  cancelButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    passwordInput.value = "";
    openButton.focus();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorMessage.hidden = true;
    confirmButton.disabled = true;

    try {
      const response = await fetch(form.action, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: new URLSearchParams(new FormData(form)),
      });

      if (response.redirected) {
        window.location.assign(response.url);
        return;
      }

      const messages = {
        403: "The administrator password is missing or incorrect. Please try again.",
        404: "This message could not be found. It may already have been deleted.",
        503: "Message deletion is not enabled on this application.",
      };
      showError(messages[response.status] || "The message could not be deleted. Please try again.");
    } catch {
      showError("The message could not be deleted. Check your connection and try again.");
    } finally {
      confirmButton.disabled = false;
    }
  });
})();
