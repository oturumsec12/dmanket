"use strict";

// Admin ve anket oturumları birbirinden bağımsızdır.
const AdminAPI = (() => {
  const adres = "https://gfcclcgwsupmgaevupxo.supabase.co/functions/v1/admin-api";
  const anahtar = "dmanket.admin.oturum.v1";
  const servisHatasi = "İşlem gerçekleştirilemedi. Lütfen tekrar deneyin.";
  const gecerli = kod => typeof kod === "string" && /^[0-9a-f]{64}$/.test(kod);

  function oku() {
    try {
      const bilgi = JSON.parse(sessionStorage.getItem(anahtar));
      if (gecerli(bilgi?.oturum) && Number.isFinite(bilgi.bitis) && bilgi.sure > 0) return bilgi;
    } catch {}
    return null;
  }

  function kalan() {
    return Math.max(0, (oku()?.bitis || 0) - Date.now());
  }

  function kaydet(oturum, sure, baslangic) {
    sessionStorage.setItem(anahtar, JSON.stringify({ oturum, sure, bitis: baslangic + sure }));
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
    return istek("cikis", { oturum: bilgi.oturum }).catch(() => {});
  }

  async function giris(parola, sinyal) {
    const baslangic = Date.now();
    const veri = await istek("giris", { parola }, sinyal);
    if (!gecerli(veri?.oturum)) throw new Error(servisHatasi);
    try {
      const sure = veri.hareketsizlik_saniye * 1000;
      if (sinyal.aborted || !Number.isFinite(sure) || sure <= 0) throw new Error();
      kaydet(veri.oturum, sure, baslangic);
    } catch {
      istek("cikis", { oturum: veri.oturum }).catch(() => {});
      throw new Error(servisHatasi);
    }
  }

  async function sorgula(islem, alanlar = {}) {
    const bilgi = oku();
    const baslangic = Date.now();
    if (!bilgi || bilgi.bitis <= baslangic) throw new Error(servisHatasi);
    const veri = await istek(islem, { ...alanlar, oturum: bilgi.oturum });
    const son = oku();
    if (son?.oturum !== bilgi.oturum) throw new Error(servisHatasi);
    // Yetki kontrolü sunucuda hareketsizlik süresini uzatmaz.
    if (islem !== "yetki_kontrol" && son.bitis < baslangic + bilgi.sure) {
      kaydet(bilgi.oturum, bilgi.sure, baslangic);
    }
    return veri;
  }

  return Object.freeze({ giris, kapat, kalan, sorgula, servisHatasi });
})();
