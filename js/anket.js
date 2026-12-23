"use strict";

(() => {
  const $ = selector => document.querySelector(selector);
  const panel = $("#panel");
  const scroller = $("#scroll");
  const tabs = [$("#first"), $("#second")];
  const saveButtons = document.querySelectorAll('[data-action="save"]');
  const finishButton = $(".finish");
  const choices = ["EN_AZ", "EN_COK"];
  const sizes = [24, 28];
  const session = AnketAPI.oku();
  const positions = [0, 0];
  const dateFormat = new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });

  let sections, codes, version, saved, answers;
  let tab = 0;
  let editable = false;
  let completed = false;
  let markMissing = false;
  let saving = false;
  let conflict = false;
  let dirty = false;
  let feedback, deadlineTimer, checkingDate;
  let lastCheck = 0;

  function request(islem, params = {}) {
    return AnketAPI.istek(islem, { ...params, oturum: session.oturum });
  }

  // Giriş ekranı, aynı sekmenin önceki oturumunu sunucuda sonlandırır.
  function leave() {
    location.replace("./index.html");
  }

  function showError(message, reload = false) {
    const banner = $("#error");
    banner.classList.toggle("full", $("header").hidden);
    $("#error span").textContent = message;
    $("#retry").hidden = !reload;
    banner.hidden = !message;
  }

  function handleError(error, initial = false) {
    if (error.durum === 401) {
      dirty = false;
      saving = false;
      leave();
      return;
    }
    if (error.kod === "kayit_degisti") conflict = true;
    if (error.kod === "sure_doldu") {
      editable = false;
      $("time").classList.add("closed");
      refreshSettings();
    }
    showError(error.kod ? error.message : AnketAPI.servisHatasi, initial || conflict);
  }

  function validate(form, record) {
    if (!["K", "G"].includes(form.rol) || !form.form_basligi || form.bolumler?.length !== 2 ||
        (form.rol === "G" && !/^[A-Za-zÇĞİÖŞÜçğıöşü]\*( [A-Za-zÇĞİÖŞÜçğıöşü]\*)+$/.test(session.maskeliAd)) ||
        !record.cevaplar || !["Başlanmadı", "Devam Ediyor", "Tamamlandı"].includes(record.durum) ||
        (record.son_kayit_zamani !== null && !Number.isFinite(Date.parse(record.son_kayit_zamani)))) {
      throw new Error();
    }
    const keys = new Set();
    form.bolumler.forEach((part, index) => {
      const block = index === 0;
      if (part.bolum_no !== index + 1 || part.soru_tipi !== (block ? "BLOK" : "SKALA") ||
          part.sorular.length !== (block ? 72 : 28) || !part.bolum_basligi || !part.yonerge ||
          (!block && (!part.skala_alt_aciklama || !part.skala_ust_aciklama))) throw new Error();
      part.sorular.forEach((q, i) => {
        const key = q.soru_kodu;
        const expected = form.rol + (block ? "B" : "S") + String(i + 1).padStart(2, "0");
        if (!q.soru || key !== expected || q.sira_no !== i + (block ? 1 : 73) ||
            (block && (q.blok_no !== Math.floor(i / 3) + 1 || q.blok_ici_sira !== (i % 3) + 1))) {
          throw new Error();
        }
        keys.add(key);
        const value = record.cevaplar[key];
        if (value != null && (block ? !choices.includes(value) :
            !Number.isInteger(value) || value < 1 || value > 7)) throw new Error();
      });
    });
    if (Object.keys(record.cevaplar).some(key => !keys.has(key))) throw new Error();
    return [...keys];
  }

  function setDeadline(settings) {
    const deadline = new Date(settings.son_tarih);
    if (!Number.isFinite(deadline.getTime()) || typeof settings.duzenlenebilir !== "boolean") throw new Error();
    const parts = Object.fromEntries(dateFormat.formatToParts(deadline).map(p => [p.type, p.value]));
    $("time").dateTime = settings.son_tarih;
    $("time span").textContent = parts.day + "." + parts.month + "." + parts.year +
      " " + parts.hour + "." + parts.minute;
    editable = settings.duzenlenebilir;
    $("time").classList.toggle("closed", !editable);
    lastCheck = Date.now();
    clearTimeout(deadlineTimer);
    const delay = deadline.getTime() - lastCheck;
    if (editable && delay > 0 && delay < 2147483000) {
      deadlineTimer = setTimeout(refreshSettings, delay + 250);
    }
  }

  async function refreshSettings() {
    if (!sections || checkingDate) return;
    checkingDate = true;
    try {
      const wasClosed = !editable;
      setDeadline(await request("ayarlar"));
      if (wasClosed && editable && !conflict) showError("");
      updateControls();
    } catch (error) {
      // Kayıt sırasında geçerli son tarihi sunucu her durumda yeniden denetler.
      if (error.durum === 401) handleError(error);
    } finally {
      checkingDate = false;
    }
  }

  function blockKeys(i) {
    return codes.slice(3 * i, 3 * i + 3);
  }

  function done(section, i) {
    if (section === 1) return answers[codes[72 + i]] != null;
    const selected = blockKeys(i).map(k => answers[k]);
    return choices.every(value => selected.includes(value));
  }

  function firstMissing() {
    for (let section = 0; section < 2; section++) {
      for (let i = 0; i < sizes[section]; i++) {
        if (!done(section, i)) return { section, i };
      }
    }
    return null;
  }

  function item(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function block(i) {
    const card = item("section", "card block");
    card.setAttribute("aria-labelledby", "b" + i);
    const heading = item("div", "line columns");
    const badge = item("h3", "badge", "Blok " + (i + 1));
    badge.id = "b" + i;
    badge.append($("#first .ok").cloneNode(true));
    const columns = ["En az", "En çok"];
    heading.append(badge, ...columns.map(title => item("span", "", title)));
    card.append(heading);
    for (let row = 0; row < 3; row++) {
      const line = item("div", "line");
      const phrase = sections[0].sorular[3 * i + row].soru;
      line.append(item("p", "statement", phrase));
      columns.forEach((label, col) => {
        const button = item("button", "choice");
        button.setAttribute("aria-label", label + " · " + phrase);
        button.dataset.row = row;
        button.dataset.col = col;
        line.append(button);
      });
      card.append(line);
    }
    return card;
  }

  function scale(i) {
    const card = item("section", "card scale");
    const label = item("h3");
    label.id = "q" + i;
    label.append(item("b", "", (i + 1) + "."), item("span", "", sections[1].sorular[i].soru));
    card.setAttribute("aria-labelledby", label.id);
    const options = item("div", "numbers");
    options.setAttribute("role", "group");
    options.setAttribute("aria-labelledby", label.id);
    for (let n = 1; n <= 7; n++) {
      const button = item("button", "number", n);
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

  function drawCard(i) {
    const card = panel.children[i];
    const complete = done(tab, i);
    card.classList.toggle("done", complete);
    card.classList.toggle("invalid", markMissing && !complete);
    for (const button of card.querySelectorAll("button")) {
      const { row, col, n } = button.dataset;
      const selected = tab === 0 ? answers[codes[i * 3 + Number(row)]] === choices[col] :
        answers[codes[72 + i]] === Number(n);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  function progress() {
    let total = 0;
    sizes.forEach((max, section) => {
      let count = 0;
      for (let i = 0; i < max; i++) if (done(section, i)) count++;
      total += count;
      tabs[section].querySelector("small").textContent = "(" + count + "/" + max + ")";
      tabs[section].classList.toggle("done", count === max);
    });
    const pct = 100 * total / 52;
    $("#total").textContent = total + " / 52";
    $("#percent").textContent = "%" + pct.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
    $(".track").setAttribute("aria-valuenow", total);
    $("#bar").style.width = pct + "%";
  }

  function updateControls() {
    const locked = !editable || saving || conflict;
    document.body.classList.toggle("busy", saving);
    panel.setAttribute("aria-busy", String(saving));
    for (const button of panel.querySelectorAll("button")) button.disabled = locked;
    for (const button of saveButtons) {
      button.hidden = !editable;
      button.disabled = locked;
      button.dataset.saved = String(Boolean(feedback));
      button.querySelector("use").setAttribute("href", feedback ? "#check" : "#save");
      button.querySelector("span").textContent = feedback ? "Kaydedildi" :
        completed ? "Değişiklikleri Kaydet" : "Taslak Olarak Kaydet";
    }
    finishButton.hidden = tab === 0 || !editable;
    finishButton.disabled = locked || completed;
    finishButton.dataset.saved = String(completed);
    finishButton.querySelector("span").textContent = completed ? "Tamamlandı" : "Anketi Tamamla";
    for (const b of document.querySelectorAll(".exit")) b.disabled = saving;
  }

  function fitInstructions() {
    if ($("header").hidden) return;
    const text = $("#text"), visible = text.clientHeight, full = text.scrollHeight;
    $("#rail").hidden = full <= visible + 1;
    text.tabIndex = full > visible + 1 ? 0 : -1;
    $("#thumb").style.height = (100 * visible / full) + "%";
    $("#thumb").style.top = (100 * text.scrollTop / full) + "%";
  }

  function render() {
    $("#heading").textContent = sections[tab].bolum_basligi;
    $("#text").textContent = sections[tab].yonerge;
    $("#text").scrollTop = 0;
    $(".ends").hidden = tab === 0;
    tabs.forEach((button, index) => {
      button.setAttribute("aria-selected", String(tab === index));
      button.tabIndex = tab === index ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", tabs[tab].id);
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < sizes[tab]; i++) {
      const card = tab === 0 ? block(i) : scale(i);
      card.dataset.index = i;
      card.tabIndex = -1;
      fragment.append(card);
    }
    panel.replaceChildren(fragment);
    for (let i = 0; i < sizes[tab]; i++) drawCard(i);
    $('[data-action="previous"]').hidden = tab === 0;
    $('[data-action="next"]').hidden = tab === 1;
    progress();
    updateControls();
    fitInstructions();
    scroller.scrollTop = positions[tab];
  }

  function switchTab(section) {
    if (section === tab) return;
    positions[tab] = scroller.scrollTop;
    tab = section;
    render();
    tabs[tab].focus({ preventScroll: true });
  }

  function scrollToCard(index, focus) {
    const card = panel.children[index];
    if (focus) card.focus({ preventScroll: true });
    scroller.scrollTop += card.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 14;
  }

  function change(button) {
    if (saving || conflict || !editable) return;
    const i = Number(button.closest(".card").dataset.index);
    if (tab === 0) {
      const keys = blockKeys(i);
      const key = keys[button.dataset.row];
      const choice = choices[button.dataset.col];
      const reset = answers[key] === choice;
      for (const other of keys) {
        if (answers[other] === choice) delete answers[other];
      }
      if (!reset) answers[key] = choice;
    } else {
      const key = codes[72 + i];
      const n = Number(button.dataset.n);
      if (answers[key] === n) delete answers[key];
      else answers[key] = n;
    }
    dirty = codes.some(key => saved[key] !== answers[key]);
    clearTimeout(feedback);
    feedback = null;
    showError("");
    drawCard(i);
    progress();
    updateControls();
  }

  async function save(finish) {
    if (saving || conflict || !editable) return;
    const complete = finish || completed;
    const missing = complete && firstMissing();
    if (missing) {
      markMissing = true;
      positions[tab] = scroller.scrollTop;
      tab = missing.section;
      render();
      scrollToCard(missing.i, true);
      return;
    }

    // Her iki bölümde değişen yanıtları gönder. null, kaydedilmiş bir seçimi kaldırır.
    const changes = {};
    for (const code of codes) {
      if (answers[code] !== saved[code]) changes[code] = answers[code] ?? null;
    }
    saving = true;
    clearTimeout(feedback);
    feedback = null;
    showError("");
    updateControls();
    try {
      const result = await request(complete ? "tamamla" : "taslak_kaydet", {
        cevaplar: changes,
        son_kayit_zamani: version
      });
      if (!result.son_kayit_zamani || (complete && result.durum !== "Tamamlandı")) throw new Error();
      // Sürüm kontrolü için zaman damgasını milisaniyeye yuvarlamadan kullan.
      version = result.son_kayit_zamani;
      completed = result.durum === "Tamamlandı";
      saved = { ...answers };
      dirty = false;
      feedback = setTimeout(() => {
        feedback = null;
        updateControls();
      }, 2000);
    } catch (error) {
      handleError(error);
    } finally {
      saving = false;
      updateControls();
    }
  }

  async function start() {
    if (!session) {
      leave();
      return;
    }
    try {
      const [form, record, settings] = await Promise.all([
        request("sorular"), request("cevaplar"), request("ayarlar")
      ]);
      codes = validate(form, record);
      sections = form.bolumler;
      answers = Object.fromEntries(Object.entries(record.cevaplar).filter(([, value]) => value != null));
      saved = { ...answers };
      version = record.son_kayit_zamani;
      completed = record.durum === "Tamamlandı";
      const observer = form.rol === "G";
      document.title = $("#title").textContent = form.form_basligi;
      $("#role").textContent = observer ? "Gözlemci" : "Katılımcı";
      $("#target").hidden = !observer;
      $("#target b").textContent = observer ? session.maskeliAd : "";
      $(".ends span:first-child").textContent = "1 = " + sections[1].skala_alt_aciklama;
      $(".ends span:last-child").textContent = "7 = " + sections[1].skala_ust_aciklama;
      setDeadline(settings);
      const resume = record.durum === "Devam Ediyor" && firstMissing();
      if (resume) tab = resume.section;
      $("header").hidden = scroller.hidden = false;
      render();
      if (resume && resume.i > 0) scrollToCard(resume.i, false);
    } catch (error) {
      $("header").hidden = scroller.hidden = true;
      handleError(error, true);
    } finally {
      $("#loading").hidden = true;
    }
  }

  panel.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button) change(button);
  });
  tabs.forEach((button, i) => {
    button.addEventListener("click", () => switchTab(i));
    button.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      switchTab(event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - i);
    });
  });
  for (const button of saveButtons) button.addEventListener("click", () => save(false));
  finishButton.addEventListener("click", () => save(true));
  $('[data-action="previous"]').addEventListener("click", () => switchTab(0));
  $('[data-action="next"]').addEventListener("click", () => switchTab(1));
  for (const button of document.querySelectorAll(".exit")) button.addEventListener("click", leave);
  $("#retry").addEventListener("click", () => location.reload());
  $("#text").addEventListener("scroll", fitInstructions, { passive: true });
  window.addEventListener("resize", fitInstructions);
  window.addEventListener("focus", () => {
    if (!editable || Date.now() - lastCheck > 30000) refreshSettings();
  });
  window.addEventListener("beforeunload", event => {
    if (!dirty && !saving) return;
    event.preventDefault();
    event.returnValue = true;
  });
  window.addEventListener("pagehide", () => {
    clearTimeout(deadlineTimer);
    $("header").hidden = scroller.hidden = true;
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });

  start();
})();
