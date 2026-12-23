"use strict";

const form = document.querySelector("#giris");
const adminGirisi = form.hasAttribute("data-admin");
const girisAPI = adminGirisi ? AdminAPI : AnketAPI;
const parola = document.querySelector("#parola");
const goster = document.querySelector("#goster");
const gonder = document.querySelector("#giris-yap");
const durum = document.querySelector("#durum");

let yonleniyor = false;
let istek = null;

function maskele(gizli) {
  parola.type = gizli ? "password" : "text";
  goster.setAttribute("aria-pressed", String(!gizli));
}

function bildir(tur, mesaj) {
  form.dataset.durum = tur;
  durum.textContent = mesaj;
  if (tur === "gecersiz") {
    parola.setAttribute("aria-invalid", "true");
    parola.focus();
    parola.select();
  } else {
    parola.removeAttribute("aria-invalid");
  }
}

function duzenle() {
  bildir("", "");
  gonder.disabled = false;

  const kod = parola.value.replace(/[a-z]/g, harf => harf.toUpperCase());
  if (kod !== parola.value) {
    const konum = parola.selectionStart;
    parola.value = kod;
    parola.setSelectionRange(konum, konum);
  }
}

parola.addEventListener("input", duzenle);
parola.addEventListener("paste", olay => {
  if (!olay.clipboardData || parola.readOnly) return;
  olay.preventDefault();
  const metin = olay.clipboardData.getData("text/plain").trim();
  if (metin.length > 6) {
    parola.value = "";
    duzenle();
    bildir("gecersiz", "Giriş parolası geçersiz.");
    return;
  }
  if (metin.length === 6) {
    parola.value = metin;
  } else {
    parola.setRangeText(metin, parola.selectionStart, parola.selectionEnd, "end");
    parola.value = parola.value.slice(0, 6);
  }
  duzenle();
});

goster.addEventListener("click", () => {
  const bas = parola.selectionStart;
  const son = parola.selectionEnd;
  maskele(parola.type === "text");
  parola.focus();
  parola.setSelectionRange(bas, son);
});

form.addEventListener("submit", async olay => {
  olay.preventDefault();
  if (istek || yonleniyor) return;
  duzenle();
  if (!parola.validity.valid) {
    bildir("gecersiz", "Giriş parolası geçersiz.");
    return;
  }

  const kontrol = new AbortController();
  istek = kontrol;
  form.setAttribute("aria-busy", "true");
  parola.readOnly = true;
  goster.disabled = gonder.disabled = true;
  maskele(true);

  try {
    await girisAPI.giris(parola.value, kontrol.signal);
    if (istek !== kontrol) return;
    yonleniyor = true;
    parola.value = "";
    bildir("onay", "Giriş başarılı.");
    window.location.replace(adminGirisi ? "./yonetim.html" : "./anket.html");
  } catch (hata) {
    if (istek === kontrol) {
      yonleniyor = false;
      bildir(hata.durum === 401 ? "gecersiz" : "hata", hata.message);
    }
  } finally {
    if (istek === kontrol) {
      istek = null;
      form.removeAttribute("aria-busy");
      parola.readOnly = false;
      goster.disabled = false;
      gonder.disabled = yonleniyor;
    }
  }
});

window.addEventListener("pagehide", () => {
  istek?.abort();
  istek = null;
  yonleniyor = false;
  parola.value = "";
  maskele(true);
  bildir("", "");
  form.removeAttribute("aria-busy");
  parola.readOnly = goster.disabled = gonder.disabled = false;
});

// Yalnızca açılan giriş sayfasına ait oturumu kapat.
girisAPI.kapat();
window.addEventListener("pageshow", olay => {
  if (olay.persisted) girisAPI.kapat();
});
