const ADMIN_PASSWORT = "turnier2026"; // <-- Dein Wunsch-Passwort

const urlParams = new URLSearchParams(window.location.search);
const isAdminUrl = urlParams.get("admin") === "1";

const loginOverlay = document.getElementById("loginOverlay");
const pwInput = document.getElementById("pwInput");
const pwBtn = document.getElementById("pwBtn");
const pwError = document.getElementById("pwError");

function enableAdminMode() {
  document.body.classList.remove("viewMode");
  loginOverlay.style.display = "none";
  document.querySelectorAll("input").forEach(inp => inp.disabled = false);
}

function lockInputsForViewers() {
  document.querySelectorAll(".scoreInputs input").forEach(inp => inp.disabled = true);
}

// 1. Prüfen, ob schon in dieser Sitzung eingeloggt
if (sessionStorage.getItem("isAdmin") === "true") {
  enableAdminMode();
} 
// 2. Falls ?admin=1 aufgerufen wurde -> Passwortfenster zeigen
else if (isAdminUrl) {
  loginOverlay.style.display = "flex";
  pwInput.focus();
} 
// 3. Normale Besucher -> Eingabefelder komplett sperren
else {
  lockInputsForViewers();
}

function checkPassword() {
  if (pwInput.value === ADMIN_PASSWORT) {
    sessionStorage.setItem("isAdmin", "true");
    enableAdminMode();
  } else {
    pwError.style.display = "block";
    pwInput.value = "";
    pwInput.focus();
  }
}

pwBtn.addEventListener("click", checkPassword);
pwInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") checkPassword();
});
