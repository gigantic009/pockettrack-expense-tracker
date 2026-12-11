const exportButton = document.getElementById("exportBtn");
const exportStatus = document.getElementById("exportStatus");
const deleteForm = document.getElementById("deleteForm");
const deleteStatus = document.getElementById("deleteStatus");

exportButton.addEventListener("click", async () => {
  exportStatus.textContent = "Preparing your export…";
  try {
    const response = await fetch("/api/privacy/export", { credentials: "same-origin" });
    if (response.status === 401) { window.location.href = "/"; return; }
    if (!response.ok) throw new Error("Export failed. Please try again.");
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pockettrack-data-export.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    exportStatus.textContent = "Export downloaded.";
  } catch (error) {
    exportStatus.textContent = error.message;
  }
});

deleteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!document.getElementById("confirmDelete").checked) return;
  if (!window.confirm("This permanently deletes your account and all linked financial records. Continue?")) return;
  deleteStatus.textContent = "Deleting account…";
  try {
    const response = await fetch("/api/privacy/account", {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmEmail: document.getElementById("confirmEmail").value,
        password: document.getElementById("password").value
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Account deletion failed.");
    deleteStatus.textContent = "Account deleted. Redirecting…";
    window.location.href = "/";
  } catch (error) {
    deleteStatus.textContent = error.message;
  }
});
