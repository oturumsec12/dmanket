"use strict";

(() => {
  const $ = selector => document.querySelector(selector);
  const session = AnketAPI.oku();
  if (!session) {
    location.replace("./index.html");
    return;
  }
  const panel = $("#panel");
  const next = $("#next");
  const scroller = $("#scroll");
  const choices = ["EN_AZ", "EN_COK"];
  const sectionNames = ["", "Birinci", "İkinci", "Üçüncü", "Dördüncü"];
  const updates = typeof BroadcastChannel === "function" ? new BroadcastChannel("dmanket.v3") : null;
  const dateFormat = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });

  let step = null;
  let selections = {};
  let pending = [];
  let saving = false;
  let failed = false;
  let waiting = false;
  let refreshNeeded = false;
  let closed = false;
  let deadlineTimer;
  let idleTimer;

  async function request(islem, params = {}) {
    const data = await AnketAPI.istek(islem, { ...params, oturum: session.oturum });
    if (!closed) {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(leave, 7200000);
    }
    return data;
  }

  function leave() {
    if (closed) return;
    stop();
    AnketAPI.kapat();
    location.replace("./index.html");
  }

  function hide() {
    $("header").hidden = scroller.hidden = true;
    $("#terminal").hidden = $("#error").hidden = true;
    $("#loading").hidden = false;
  }

  function clearStep() {
    clearTimeout(deadlineTimer);
    step = null;
    selections = {};
    pending = [];
    failed = false;
    panel.replaceChildren();
    $("#target b").textContent = $("#status").textContent = "";
    next.disabled = true;
  }

  function stop() {
    closed = true;
    clearTimeout(idleTimer);
    updates?.close();
    hide();
    clearStep();
  }

  function terminal(complete) {
    hide();
    clearStep();
    $("#terminal h1").textContent = complete ? "Anket tamamlandı." : "Anketin kayıt süresi doldu.";
    $("#terminal .success").hidden = !complete;
    $("#loading").hidden = $("#retry").hidden = true;
    $("#terminal").hidden = false;
  }

  function showError(error) {
    if (closed) return;
    if (error.durum === 401) return leave();
    hide();
    if (!failed) clearStep();
    $("#loading").hidden = true;
    $("#error span").textContent = AnketAPI.servisHatasi;
    $("#error").classList.add("full");
    $("#error").hidden = $("#retry").hidden = false;
  }

  function setDeadline(value) {
    const deadline = new Date(value);
    const parts = Object.fromEntries(dateFormat.formatToParts(deadline).map(p => [p.type, p.value]));
    $("time").dateTime = value;
    $("time span").textContent = parts.day + "." + parts.month + "." + parts.year + " " + parts.hour + "." + parts.minute;
    clearTimeout(deadlineTimer);
    const remaining = deadline.getTime() - Date.now();
    if (remaining > 0 && remaining < 2147483000) deadlineTimer = setTimeout(refresh, remaining + 200);
  }

  function progress(data) {
    const n = data.tamamlanan_birim, total = data.toplam_birim, pct = data.ilerleme_yuzdesi;
    if (!Number.isInteger(n) || !Number.isInteger(total) || total < 1 || n < 0 || n > total ||
        !Number.isFinite(pct) || pct < 0 || pct > 100) throw new Error();
    $(".track").setAttribute("aria-valuemax", total);
    $(".track").setAttribute("aria-valuenow", n);
    $("#total").textContent = n + " / " + total;
    $("#percent").textContent = "%" + pct.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
    $("#bar").style.width = pct + "%";
    setDeadline(data.son_tarih);
  }

  function fitInstructions() {
    if ($("header").hidden) return;
    const text = $("#text"), visible = text.clientHeight, full = text.scrollHeight;
    $("#rail").hidden = full <= visible + 1;
    text.tabIndex = full > visible + 1 ? 0 : -1;
    $("#thumb").style.height = (100 * visible / full) + "%";
    $("#thumb").style.top = (100 * text.scrollTop / full) + "%";
  }

  function item(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function block() {
    const card = item("section", "card block");
    card.setAttribute("aria-labelledby", "block-label");
    const heading = item("div", "line columns");
    const badge = item("h3", "badge", "Blok " + step.adim_no);
    badge.id = "block-label";
    const columns = ["En az", "En çok"];
    heading.append(badge, ...columns.map(title => item("span", "", title)));
    card.append(heading);
    step.sorular.forEach((q, row) => {
      const line = item("div", "line");
      line.append(item("p", "statement", q.soru));
      columns.forEach((label, col) => {
        const button = item("button", "choice");
        button.setAttribute("aria-label", label + " · " + q.soru);
        button.dataset.row = row;
        button.dataset.col = col;
        line.append(button);
      });
      card.append(line);
    });
    return card;
  }

  function scale() {
    const card = item("section", "card scale");
    const label = item("h3");
    label.id = "scale-label";
    label.append(item("b", "", step.adim_no + "."), item("span", "", step.sorular[0].soru));
    card.setAttribute("aria-labelledby", label.id);
    const options = item("div", "numbers");
    options.setAttribute("role", "group");
    options.setAttribute("aria-labelledby", label.id);
    for (let n = 1; n <= 7; n++) {
      const button = item("button", "number", n);
      button.dataset.row = 0;
      button.dataset.n = n;
      if (n === 1 || n === 7) {
        button.setAttribute("aria-label", n === 1 ? $(".ends span:first-child").textContent :
          $(".ends span:last-child").textContent);
      }
      options.append(button);
    }
    card.append(label, options);
    return card;
  }

  function valueOf(button) {
    return button.dataset.n ? Number(button.dataset.n) : choices[button.dataset.col];
  }

  function valid() {
    const values = Object.values(selections);
    return step.soru_tipi === "BLOK" ? values.length === 2 && choices.every(x => values.includes(x))
      : values.length === 1 && Number.isInteger(values[0]) && values[0] >= 1 && values[0] <= 7;
  }

  function controls(state) {
    if (!step || closed) return;
    for (const button of panel.querySelectorAll("button")) {
      const key = step.sorular[button.dataset.row].soru_kodu;
      button.setAttribute("aria-pressed", String(selections[key] === valueOf(button)));
      button.disabled = waiting;
    }
    $(".tools .exit").disabled = saving || waiting;
    $("#again").hidden = !failed;
    $(".feedback").dataset.state = state;
    $("#status").textContent = ({
      saving: "Kaydediliyor…", saved: "Kaydedildi", error: "Kayıt başarısız. Tekrar deneyin."
    })[state] || "";
    next.disabled = waiting || saving || failed || pending.length > 0 || !valid();
  }

  function render(data, focus = false) {
    if (closed) return;
    if (data.durum === "Tamamlandı" || data.kapali) return terminal(data.durum === "Tamamlandı");
    const observer = data.rol === "G", triple = data.soru_tipi === "BLOK";
    if ((!observer && data.rol !== "K") || !data.form_basligi || !data.yonerge ||
        (observer && !/^[A-Za-zÇĞİÖŞÜçğıöşü]\*( [A-Za-zÇĞİÖŞÜçğıöşü]\*)+$/.test(data.maskeli_ad)) ||
        (!triple && data.soru_tipi !== "SKALA") || data.sorular?.length !== (triple ? 3 : 1) ||
        !data.sorular.every(q => q.soru && q.soru_kodu) || !Number.isSafeInteger(data.adim_id) ||
        !Number.isSafeInteger(data.kayit_surumu) || typeof data.son_adim !== "boolean") throw new Error();
    const same = step?.adim_id === data.adim_id;
    const keep = same && failed && step.kayit_surumu === data.kayit_surumu;
    const sectionChanged = step?.bolum_no !== data.bolum_no;
    step = data;
    if (!keep) {
      selections = { ...step.cevaplar };
      pending = [];
      failed = false;
    }
    document.title = $("#title").textContent = step.form_basligi;
    $("#role").textContent = observer ? "Gözlemci" : "Katılımcı";
    $("#target").hidden = !observer;
    $("#target b").textContent = observer ? step.maskeli_ad : "";
    $("#heading").textContent = step.bolum_basligi;
    if (sectionChanged) {
      $("#text").textContent = step.yonerge;
      $("#text").scrollTop = 0;
    }
    $(".ends").hidden = triple;
    $(".ends span:first-child").textContent = triple ? "" : "1 = " + step.skala_alt_aciklama;
    $(".ends span:last-child").textContent = triple ? "" : "7 = " + step.skala_ust_aciklama;
    const section = sectionNames[step.bolum_no] || step.bolum_no + ".";
    $("#position").textContent = section + " Bölüm — " + (triple ? "Blok " : "Soru ") + step.adim_no + " / " + step.bolum_adet;
    $("#next span").textContent = step.son_adim ? "Anketi Tamamla" : "Sonraki";
    $("#next use").setAttribute("href", step.son_adim ? "#check" : "#right");
    progress(step);
    const card = triple ? block() : scale();
    card.tabIndex = -1;
    panel.replaceChildren(card);
    $("#loading").hidden = $("#error").hidden = $("#terminal").hidden = true;
    $("header").hidden = scroller.hidden = false;
    if (!same) scroller.scrollTop = 0;
    fitInstructions();
    controls(failed ? "error" : Object.keys(selections).length ? "saved" : "");
    if (focus) card.focus({ preventScroll: true });
  }

  function version() {
    return { adim_id: step.adim_id, kayit_surumu: step.kayit_surumu };
  }

  function checkAgain() {
    if (refreshNeeded && !closed && !document.hidden) refresh();
  }

  async function refresh() {
    if (closed) return;
    if (waiting || saving) {
      refreshNeeded = true;
      return;
    }
    refreshNeeded = false;
    waiting = true;
    hide();
    try {
      const data = await request("acik_adimi_getir");
      waiting = false;
      render(data);
    } catch (error) {
      waiting = false;
      showError(error);
    }
    checkAgain();
  }

  async function save() {
    if (closed || saving || waiting || !step) return;
    saving = true;
    failed = false;
    controls("saving");
    try {
      while (pending.length && !closed) {
        const snapshot = pending[0];
        const data = await request("cevap_kaydet", { ...version(), cevaplar: snapshot });
        if (closed) return;
        if (data.adim_id !== step.adim_id || data.kayit_surumu !== step.kayit_surumu + 1) throw new Error();
        progress(data);
        step.kayit_surumu = data.kayit_surumu;
        step.cevaplar = snapshot;
        pending.shift();
      }
      saving = false;
      controls("saved");
      updates?.postMessage("refresh");
    } catch (error) {
      saving = false;
      if (closed) return;
      if (error.durum === 401) return leave();
      if (error.durum === 409) {
        pending = [];
        return refresh();
      }
      failed = true;
      pending = [{ ...selections }];
      controls("error");
    }
    checkAgain();
  }

  function change(button) {
    if (closed || waiting || !step) return;
    const key = step.sorular[button.dataset.row].soru_kodu;
    const choice = valueOf(button);
    const remove = selections[key] === choice;
    for (const code of Object.keys(selections)) {
      if (selections[code] === choice) delete selections[code];
    }
    if (!remove) selections[key] = choice;
    if (failed) pending = [];
    pending.push({ ...selections });
    if (saving) controls("saving");
    else save();
  }

  async function advance() {
    if (closed || waiting || saving || failed || !step || next.disabled || !valid()) return;
    waiting = true;
    controls("saved");
    try {
      const data = await request(step.son_adim ? "tamamla" : "sonraki_adima_gec", version());
      if (closed) return;
      waiting = false;
      render(data, true);
      updates?.postMessage("refresh");
    } catch (error) {
      waiting = false;
      if (closed) return;
      if (error.durum === 401) return leave();
      updates?.postMessage("refresh");
      return refresh();
    }
    checkAgain();
  }

  panel.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button && panel.contains(button)) change(button);
  });
  next.addEventListener("click", advance);
  $("#again").addEventListener("click", save);
  $("#retry").addEventListener("click", refresh);
  for (const button of document.querySelectorAll(".exit")) button.addEventListener("click", leave);
  $("#text").addEventListener("scroll", fitInstructions, { passive: true });
  new ResizeObserver(fitInstructions).observe($("#text"));
  updates?.addEventListener("message", event => {
    if (event.data === "refresh" && step && !document.hidden) refresh();
  });
  document.addEventListener("visibilitychange", () => {
    if (closed) return;
    if (document.hidden) {
      hide();
      refreshNeeded = true;
    } else {
      refresh();
    }
  });
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
  refresh();
})();
