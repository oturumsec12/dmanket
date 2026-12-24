"use strict";

(() => {
  let data = [];
  let closing = false;
  let busy = false;
  let expiryTimer;

  const $ = selector => document.querySelector(selector);
  const labels = ["Başlanmadı", "Devam Ediyor", "Tamamlandı"];
  const titles = ["Anket Giriş Kodu","Rol","Değerlendirilen Çalışanın Kodu","Maskeli Ad","Blok","Skala","İlerleme","Durum","Son Kayıt","Tamamlanma"];
  const collator = new Intl.Collator("tr", {numeric:true,sensitivity:"base"});
  const stats = Array.from(document.querySelectorAll(".stat"));
  const searchField = $("#search");
  const filters = [searchField, $("#role"), $("#status")];
  const fullHint = searchField.placeholder;
  const compactSearch = window.matchMedia("(max-width: 940px)");
  function updateSearchHint() {
    searchField.placeholder = compactSearch.matches ? "Giriş kodu veya çalışan kodu" : fullHint;
  }
  compactSearch.addEventListener("change", updateSearchHint);
  updateSearchHint();
  const rowBody = $("tbody");
  let sortIndex = -1, reverse = false;
  const pct = n => "%"+n.toLocaleString("tr-TR",{maximumFractionDigits:2});
  const fold = s => s.toLocaleUpperCase("tr-TR").replace(/İ/g,"I").replace(/[\s*]/g,"");
  const dateKey = s => s ? s.replace(/^(\d\d)\.(\d\d)\.(\d{4}) /,"$3$2$1") : "";
  const fields = r => [r.code,r.role,r.part,r.name,r.blocks,r.scale,r.percent,r.state,dateKey(r.date),dateKey(r.end)];
  function make(tag, cls, value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value != null) el.textContent=value;
    return el;
  }
  function showDate(s) {
    if (!s) return make("span","dash","—");
    const [day,hour]=s.split(" ");
    const time=make("time","short-date",day);
    time.dateTime=day.split(".").reverse().join("-")+"T"+hour+":00+03:00";
    time.append(make("span","",hour));
    return time;
  }
  function progress(r) {
    const n=r.percent;
    const box=make("div","percent");
    const track=make("div","track");
    const fill=make("div","fill");
    fill.style.width=n+"%";
    track.append(fill);
    box.append(track,make("span","",pct(n)));
    return box;
  }
  function row(r) {
    const tr=make("tr","s"+r.state+(r.role==="Katılımcı"?" self":""));
    const cells=[r.code,r.role,r.part,r.name,r.blocks+"/"+r.totalBlocks,r.scale+"/"+r.totalScales,progress(r),make("span","pill",labels[r.state]),showDate(r.date),showDate(r.end)];
    cells.forEach((content,i)=>{
      const cell=make("td");
      cell.dataset.title=titles[i];
      cell.append(content);
      tr.append(cell);
    });
    return tr;
  }
  function sortBy(index) {
    reverse=sortIndex===index?!reverse:false;
    sortIndex=index;
    draw();
  }
  const headers=titles.map((title,i)=>{
    const th=make("th");
    th.scope="col";
    const button=make("button","",title);
    button.insertAdjacentHTML("beforeend",'<svg viewBox="0 0 12 16" aria-hidden="true"><path class="upper" d="m3 6 3-3 3 3"/><path class="lower" d="m3 10 3 3 3-3"/></svg>');
    button.addEventListener("click",()=>sortBy(i));
    th.append(button);
    $("thead tr").append(th);
    return th;
  });
  $("#sort").append(new Option("Sıralama","-1"));
  titles.forEach((name,i)=>$("#sort").append(new Option(name,String(i))));
  function draw() {
    const search=fold(searchField.value.trim());
    const role=$("#role").value, status=$("#status").value;
    const visible=data.filter(r=>
      (!role||r.role===role) &&
      (status==="all"||(status==="open"?r.state!==2:String(r.state)===status)) &&
      (!search||[r.code,r.part,r.name].some(s=>fold(s).includes(search)))
    );
    if (sortIndex>=0) visible.sort((a,b)=>{
      const x=fields(a)[sortIndex],y=fields(b)[sortIndex];
      if(x===""||y==="") return x===y?0:x===""?1:-1;
      const cmp=typeof x==="number"?x-y:collator.compare(x,y);
      return reverse?-cmp:cmp;
    });
    headers.forEach((th,i)=>{
      if(i===sortIndex) th.setAttribute("aria-sort",reverse?"descending":"ascending");
      else th.removeAttribute("aria-sort");
    });
    $("#direction svg").style.transform=reverse?"rotate(180deg)":"";
    $("#sort").value=String(sortIndex);
    for(const button of stats) {
      const value=button.dataset.value;
      button.setAttribute("aria-pressed",String(value===status&&(status!=="all"||(!role&&!search))));
    }
    rowBody.replaceChildren(...visible.map(row));
    $("#empty").textContent="0 / "+data.length;
    $("#empty").hidden=visible.length!==0;
    $(".table-wrap").scrollTop=0;
  }
  for (const button of stats) {
    const value=button.dataset.value;
    button.addEventListener("click",()=>{
      if (value==="all") { resetView(); return; }
      $("#status").value=$("#status").value===value?"all":value;
      draw();
    });
  }
  filters.forEach((control,i)=>control.addEventListener(i===0?"input":"change",draw));
  $("#sort").addEventListener("change",()=>{
    sortIndex=Number($("#sort").value);
    reverse=false;
    draw();
  });
  $("#direction").addEventListener("click",()=>{
    if(sortIndex<0)sortIndex=0;
    reverse=!reverse;
    draw();
  });
  function resetView() {
    $("#search").value="";
    $("#role").value="";
    $("#status").value="all";
    sortIndex=-1;
    reverse=false;
    draw();
  }

  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  function turkeyTime(value) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(value)).map(p => [p.type, p.value]));
    return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day + "T" + parts.hour + ":" + parts.minute;
  }
  function displayDate(value) {
    if (!value) return "";
    const [day, hour] = turkeyTime(value).split("T");
    return day.split("-").reverse().join(".") + " " + hour;
  }
  function populate(rows) {
    data = rows.map(r => ({
      code: r.anket_kodu, role: r.rol, part: r.katilimci_kodu, name: r.maskeli_isim,
      blocks: r.tamamlanan_blok_sayisi, scale: r.cevaplanan_skala_sorusu_sayisi,
      totalBlocks: r.toplam_blok, totalScales: r.toplam_skala,
      percent: r.ilerleme_yuzdesi, state: labels.indexOf(r.anket_durumu),
      date: displayDate(r.son_kayit_tarihi), end: displayDate(r.tamamlanma_tarihi)
    }));
    const counts = labels.map((_, i) => data.filter(r => r.state === i).length);
    for (const button of stats) {
      const value = button.dataset.value;
      button.querySelector("strong").textContent = value === "all" ? data.length : counts[value];
    }
    const completed = data.length ? counts[2] * 100 / data.length : 0;
    $(".progress .fill").style.width = completed + "%";
    $(".progress .track").setAttribute("aria-valuenow", completed.toFixed(2));
    $("#overall").textContent = pct(completed);
    draw();
  }

  const dateInput=$("#date"),timeInput=$("#time");
  let timeout;
  function dateFeedback(saved) {
    clearTimeout(timeout);
    $("#save").classList.toggle("saved",saved);
    $("#save use").setAttribute("href",saved?"#check":"#disk");
    $("#save span").textContent=saved?"Kaydedildi":"Kaydet";
    if(saved)timeout=setTimeout(()=>dateFeedback(false),2000);
  }
  function restoreDate(value) {
    const savedDate=turkeyTime(value).split("T");
    timeInput.value=savedDate[1];
    $("#dayPicker").value=savedDate[0];
    $("#hourPicker").value=savedDate[1];
    dateInput.value=savedDate[0].split("-").reverse().join(".");
    for (const el of [dateInput,timeInput]) el.removeAttribute("aria-invalid");
    dateFeedback(false);
  }
  function syncField(field,picker,isDate) {
    picker.addEventListener("input",()=>{
      field.value=isDate?picker.value.split("-").reverse().join("."):picker.value;
      field.removeAttribute("aria-invalid");
    });
    field.addEventListener("input",()=>{
      field.removeAttribute("aria-invalid");
      const digits=field.value.replace(/\D/g,"");
      if(isDate && digits.length===8) field.value=digits.slice(0,2)+"."+digits.slice(2,4)+"."+digits.slice(4);
      if(!isDate && digits.length===4) field.value=digits.slice(0,2)+":"+digits.slice(2);
      picker.value=isDate?field.value.split(".").reverse().join("-"):field.value;
    });
  }
  syncField(dateInput,$("#dayPicker"),true);
  syncField(timeInput,$("#hourPicker"),false);
  $("#deadline").addEventListener("input",()=>dateFeedback(false));
  $("#deadline").addEventListener("submit",async event=>{
    event.preventDefault();
    const dateValue=dateInput.value.split(".").reverse().join("-");
    $("#dayPicker").value=dateValue;
    $("#hourPicker").value=timeInput.value;
    const invalid=(!/^\d{2}\.\d{2}\.\d{4}$/.test(dateInput.value)||!$("#dayPicker").value)?dateInput:
      (!/^\d{2}:\d{2}$/.test(timeInput.value)||!$("#hourPicker").value)?timeInput:null;
    if(invalid) {
      invalid.setAttribute("aria-invalid","true");
      invalid.focus();
      invalid.select();
      return;
    }
    await execute(async () => {
      const result = await AdminAPI.sorgula("son_tarih_guncelle", {
        son_tarih: dateValue + "T" + timeInput.value + ":00+03:00"
      });
      restoreDate(result.son_tarih);
      dateFeedback(true);
    });
  });

  function clearScreen() {
    $("#management").hidden = true;
    $("#notice").hidden = true;
    rowBody.replaceChildren();
    data = [];
    $("#search").value = "";
    clearTimeout(expiryTimer);
  }
  function exit() {
    if (closing) return;
    closing = true;
    clearScreen();
    AdminAPI.kapat();
    location.replace("./admin.html");
  }
  function watchSession() {
    clearTimeout(expiryTimer);
    const remaining = AdminAPI.kalan();
    if (remaining <= 0) exit();
    else expiryTimer = setTimeout(watchSession, remaining);
  }
  function failure(error) {
    if (closing) return;
    if (error.durum === 401 || !AdminAPI.kalan()) return exit();
    $("#notice span").textContent = error.durum ? error.message : AdminAPI.servisHatasi;
    $("#retry").hidden = $("#leavePage").hidden = !$("#management").hidden;
    $("#notice").hidden = false;
    $("#notice").scrollIntoView({ block: "nearest" });
  }
  async function execute(task) {
    if (closing || busy) return;
    if (!AdminAPI.kalan()) return exit();
    busy = true;
    $("#notice").hidden = true;
    $("#loader").hidden = !$("#management").hidden;
    const controls = document.querySelectorAll("#deadline input, #save, #export, .reload");
    controls.forEach(el => el.disabled = true);
    try {
      await task();
    } catch (error) {
      failure(error);
    } finally {
      busy = false;
      $("#loader").hidden = true;
      controls.forEach(el => el.disabled = false);
      if (!closing) watchSession();
    }
  }
  function reload() {
    return execute(async () => {
      $(".reload").classList.add("turn");
      try {
        const [summary, rows] = await Promise.all([
          AdminAPI.sorgula("ozet"), AdminAPI.sorgula("durumlar")
        ]);
        if (closing) return;
        restoreDate(summary.son_tarih);
        populate(rows);
        $("#management").hidden = false;
      } finally {
        $(".reload").classList.remove("turn");
      }
    });
  }

  async function exportAll() {
    for (let attempt = 0; attempt < 2; attempt++) {
      const [rows, answers] = await Promise.all([
        AdminAPI.sorgula("durumlar"), AdminAPI.sorgula("cevaplar")
      ]);
      if (closing) return;
      const order = new Map(rows.map((r, i) => [r.anket_kodu, i]));
      answers.sort((a, b) => order.get(a.anket_kodu) - order.get(b.anket_kodu)
        || a.soru_sira_no - b.soru_sira_no);
      let offset = 0;
      const matches = rows.every(r => {
        const size = r.toplam_blok * 3 + r.toplam_skala;
        if (!Number.isSafeInteger(size) || size < 1 || offset + size > answers.length) return false;
        for (let i = 1; i <= size; i++) {
          const a = answers[offset++];
          if (r.anket_kodu !== a.anket_kodu || a.soru_sira_no !== i ||
              r.son_kayit_tarihi !== a.son_kayit_tarihi || r.anket_durumu !== a.anket_durumu) return false;
        }
        return true;
      });
      if (!matches || offset !== answers.length) continue;
      const file = await AdminExcel.create(rows, answers, turkeyTime);
      if (closing || !AdminAPI.kalan()) return;
      populate(rows);
      const url = URL.createObjectURL(file);
      const a = make("a");
      a.href = url;
      a.download = "dmanket_sonuclar.xlsx";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return;
    }
    throw new Error(AdminAPI.servisHatasi);
  }

  $("#export").addEventListener("click", () => execute(exportAll));
  $("#exit").addEventListener("click", exit);
  $("#leavePage").addEventListener("click", exit);
  $("#retry").addEventListener("click", reload);
  $(".reload").addEventListener("click", reload);
  window.addEventListener("pagehide", () => {
    closing = true;
    clearScreen();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
  document.addEventListener("visibilitychange", async () => {
    if (document.hidden || closing || $("#management").hidden) return;
    if (!AdminAPI.kalan()) return exit();
    try {
      const auth = await AdminAPI.sorgula("yetki_kontrol");
      if (!auth.yetkili) exit();
    } catch (error) {
      failure(error);
    }
  });

  watchSession();
  if (!closing) reload();
})();
