const ADMIN_PASSWORT = "turnier2027"; // <-- Dein Wunsch-Passwort

const urlParams = new URLSearchParams(window.location.search);
const isAdminUrl = urlParams.get("admin") === "1";

const loginOverlay = document.getElementById("loginOverlay");
const pwInput = document.getElementById("pwInput");
const pwBtn = document.getElementById("pwBtn");
const pwError = document.getElementById("pwError");

function enableAdminMode() {
  document.body.classList.remove("viewMode");
  if (loginOverlay) loginOverlay.style.display = "none";
  document.querySelectorAll("input").forEach((inp) => (inp.disabled = false));
}

window.lockInputsForViewers = function () {
  if (document.body.classList.contains("viewMode")) {
    document
      .querySelectorAll(".scoreInputs input, .team-input-group input")
      .forEach((inp) => (inp.disabled = true));
  }
};

if (sessionStorage.getItem("isAdmin") === "true") {
  enableAdminMode();
} else if (isAdminUrl && loginOverlay) {
  loginOverlay.style.display = "flex";
  pwInput.focus();
} else {
  window.lockInputsForViewers();
}

function checkPassword() {
  if (pwInput.value === ADMIN_PASSWORT) {
    sessionStorage.setItem("isAdmin", "true");
    sessionStorage.setItem("adminPw", pwInput.value); // Für den Server-Abgleich merken
    enableAdminMode();
  } else {
    pwError.style.display = "block";
    pwInput.value = "";
    pwInput.focus();
  }
}

if (pwBtn && pwInput) {
  pwBtn.addEventListener("click", checkPassword);
  pwInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") checkPassword();
  });
}
