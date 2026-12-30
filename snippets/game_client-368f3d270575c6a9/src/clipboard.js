// The browser's side of clipboard.rs.
const pasted = [];

// Ctrl+V, for which browsers ask no permission.
document.addEventListener("paste", (event) => {
  if (event.target.closest?.("dialog")) return;
  pasted.push(event.clipboardData.getData("text"));
});

export function take_pasted() { return pasted.shift(); }

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    show("Copy this:", text);
  }
}

export async function paste() {
  try {
    pasted.push(await navigator.clipboard.readText());
  } catch {
    show("Paste the code here:", "");
  }
}

// For when the clipboard is off limits: permission refused, an old browser, or no https.
function show(title, text) {
  const dialog = document.createElement("dialog");
  const form = document.createElement("form");
  const label = document.createElement("label");
  const field = document.createElement("textarea");
  const done = document.createElement("button");
  form.method = "dialog";
  field.value = text;
  field.readOnly = text !== "";
  field.spellcheck = false;
  done.textContent = "OK";
  label.append(title, field);
  form.append(label, done);
  dialog.append(form);
  dialog.addEventListener("close", () => {
    if (!field.readOnly && field.value.trim()) pasted.push(field.value);
    dialog.remove();
    document.getElementById("game").focus();
  });
  document.body.append(dialog);
  dialog.showModal();
  field.select();
}
