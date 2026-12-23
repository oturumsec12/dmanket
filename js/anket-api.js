"use strict";

// Parola yalnızca giriş isteğinde kullanılır. Oturum bu sekmenin ömrüyle sınırlıdır.
const AnketAPI = (() => {
  const adres = "https://gfcclcgwsupmgaevupxo.supabase.co/functions/v1/anket-api";
  const anahtar = "dmanket.anket.oturum.v1";
  const servisHatasi = "İşlem gerçekleştirilemedi. Lütfen tekrar deneyin.";
  const gecerli = deger => typeof deger === "string" && /^[a-f0-9]{64}$/.test(deger);

  function oku() {
    try {
      const oturum = JSON.parse(sessionStorage.getItem(anahtar));
      return gecerli(oturum?.oturum) ? oturum : null;
    } catch {
      return null;
    }
  }

  async function istek(islem, parametreler, sinyal) {
    const kontrol = new AbortController();
    const iptal = () => kontrol.abort();
    const zamanlayici = setTimeout(iptal, 35000);
    sinyal?.addEventListener("abort", iptal, { once: true });
    try {
      const yanit = await fetch(adres, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: kontrol.signal,
        keepalive: islem === "cikis",
        body: JSON.stringify({ islem, ...parametreler })
      });
      if (islem === "cikis" && yanit.ok) return;
      const sonuc = await yanit.json();
      if (!yanit.ok || sonuc.basarili !== true) {
        const hata = new Error(sonuc.mesaj || servisHatasi);
        hata.kod = sonuc.hata;
        hata.durum = yanit.status;
        throw hata;
      }
      return sonuc.veri;
    } catch (hata) {
      if (hata.durum) throw hata;
      throw new Error(servisHatasi);
    } finally {
      clearTimeout(zamanlayici);
      sinyal?.removeEventListener("abort", iptal);
    }
  }

  function kapat() {
    const bilgi = oku();
    if (!bilgi) return;
    sessionStorage.removeItem(anahtar);
    istek("cikis", { oturum: bilgi.oturum }).catch(() => {});
  }

  async function giris(parola, sinyal) {
    const veri = await istek("giris", { parola }, sinyal);
    if (!gecerli(veri?.oturum)) throw new Error(servisHatasi);
    try {
      if (sinyal.aborted) throw new Error();
      sessionStorage.setItem(anahtar, JSON.stringify({
        oturum: veri.oturum,
        maskeliAd: veri.rol === "G" ? veri.maskeli_ad : null
      }));
    } catch {
      istek("cikis", { oturum: veri.oturum }).catch(() => {});
      throw new Error(servisHatasi);
    }
  }

  return Object.freeze({ giris, oku, kapat, istek, servisHatasi });
})();
