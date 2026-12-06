const STORAGE_KEY = "ordenatusgastos_v2";
const ACCOUNTS = [
  {id:"cash",name:"Efectivo",detail:"Dinero en mano",icon:"E",style:"cash"},
  {id:"yape",name:"Yape",detail:"Billetera digital",icon:"Y",style:"yape"},
  {id:"plin",name:"Plin",detail:"Billetera digital",icon:"P",style:"plin"},
  {id:"bank",name:"Banco",detail:"Cuenta bancaria",icon:"B",style:"bank"}
];
const EXPENSE_CATEGORIES = ["Alimentación","Vivienda","Movilidad","Ocio","Educación","Servicios","Otros"];
const INCOME_CATEGORIES = ["Saldo inicial","Sueldo","Trabajos adicionales","Ventas","Otros ingresos"];
const COLORS = ["#087653","#3978c8","#e4b34f","#9b78c5","#55a9a0","#dc7777","#9aa69f"];

// Los importes se guardan en céntimos (enteros) para evitar errores de decimales.
const $ = id => document.getElementById(id);
const money = c => "S/ " + (Number(c || 0) / 100).toLocaleString("es-PE", {minimumFractionDigits:2, maximumFractionDigits:2});
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,10); };
const toCents = v => Math.round(Number(v) * 100);

let state = loadState(), movementType = "income", historyFilter = "all", chart = null, toastTimer;
let reportMonth = today().slice(0,7);

function freshState(){ return {name:"", started:false, movements:[]}; }
function validState(s){
  return s && typeof s === "object" && Array.isArray(s.movements) &&
    s.movements.every(m => m && ["income","expense","transfer"].includes(m.type) && Number.isInteger(m.amount) && m.amount > 0 && typeof m.date === "string");
}
function loadState(){
  try{
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if(!validState(parsed)) return freshState();
    return {name:String(parsed.name || ""), started:!!parsed.started, movements:parsed.movements};
  }catch(e){ return freshState(); }
}
function saveState(){
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch(e){ showToast("No se pudo guardar. Revisa el espacio del dispositivo."); }
}

function account(id){ return ACCOUNTS.find(a => a.id === id); }
function balanceOf(id, movements = state.movements){
  return movements.reduce((s,m) => {
    if(m.type === "income" && m.account === id) return s + m.amount;
    if(m.type === "expense" && m.account === id) return s - m.amount;
    if(m.type === "transfer"){ if(m.from === id) s -= m.amount; if(m.to === id) s += m.amount; }
    return s;
  }, 0);
}
function totalBalance(){ return ACCOUNTS.reduce((s,a) => s + balanceOf(a.id), 0); }
function monthTotals(month){
  const list = state.movements.filter(m => m.date.slice(0,7) === month);
  const sum = type => list.filter(m => m.type === type).reduce((s,m) => s + m.amount, 0);
  return {income:sum("income"), expense:sum("expense"), list};
}
function monthLabel(month){ const [y,m] = month.split("-"); return new Date(y, m-1, 1).toLocaleDateString("es-PE", {month:"long", year:"numeric"}); }
function shiftMonth(month, delta){ const [y,m] = month.split("-").map(Number); const d = new Date(y, m-1+delta, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; }

function showToast(message){ const el = $("toast"); el.textContent = message; el.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600); }
function dateLabel(v){ if(!v) return ""; const [y,m,d] = v.split("-"); return `${d}/${m}/${y}`; }
function typeLabel(t){ return t === "income" ? "Ingreso" : t === "expense" ? "Gasto" : "Transferencia"; }
function typeSign(m){ return m.type === "income" ? "+" : m.type === "expense" ? "−" : ""; }
function movementIcon(m){ return m.type === "income" ? "↗" : m.type === "expense" ? "↘" : "⇄"; }
function escapeHtml(s){ return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function newId(){ return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2); }

function render(){
  const cur = monthTotals(today().slice(0,7)), rep = monthTotals(reportMonth), total = totalBalance();
  $("totalBalance").textContent = money(total);
  $("accountsTotal").textContent = money(total);
  $("accountsCount").textContent = `${ACCOUNTS.length} cuentas`;
  $("homeIncome").textContent = money(cur.income);
  $("homeExpense").textContent = money(cur.expense);
  $("greeting").textContent = state.name ? `Hola, ${state.name} 👋` : "Hola 👋";
  $("avatar").textContent = state.name ? state.name[0].toUpperCase() : "•";
  $("reportIncome").textContent = money(rep.income);
  $("reportExpense").textContent = money(rep.expense);
  $("netBalance").textContent = money(rep.income - rep.expense);
  $("chartTotal").textContent = money(rep.expense).replace(".00","");
  $("reportMonth").textContent = monthLabel(reportMonth);
  $("nextMonth").disabled = reportMonth >= today().slice(0,7);
  renderMovements(); renderAccounts(); renderChart(rep.list);
}
function sortedMovements(){
  return [...state.movements].sort((a,b) => b.date.localeCompare(a.date) || (b.createdAt || "").localeCompare(a.createdAt || ""));
}
function movementMarkup(m, withDelete){
  const cls = m.type === "income" ? "positive" : m.type === "expense" ? "negative" : "transfer-color";
  const amount = m.type === "transfer" ? money(m.amount) : `${typeSign(m)} ${money(m.amount)}`;
  const detail = m.type === "transfer" ? `${account(m.from)?.name || "Cuenta"} → ${account(m.to)?.name || "Cuenta"}` : `${m.category || typeLabel(m.type)} · ${account(m.account)?.name || ""}`;
  const del = withDelete ? `<button class="del-btn" data-del="${escapeHtml(m.id)}" aria-label="Eliminar movimiento">🗑</button>` : "";
  return `<div class="movement-item"><div class="movement-icon ${m.type}">${movementIcon(m)}</div><div class="movement-info"><strong>${escapeHtml(m.description || m.category || typeLabel(m.type))}</strong><small>${escapeHtml(detail)} · ${dateLabel(m.date)}</small></div><div class="movement-amount ${cls}">${amount}</div>${del}</div>`;
}
function renderMovements(){
  const sorted = sortedMovements();
  $("recentList").innerHTML = sorted.slice(0,4).map(m => movementMarkup(m,false)).join("") || `<div class="empty-state"><span>◷</span><strong>Sin movimientos todavía</strong><p>Registra tu primer ingreso o gasto.</p></div>`;
  const filtered = historyFilter === "all" ? sorted : sorted.filter(m => m.type === historyFilter);
  $("historyList").innerHTML = filtered.map(m => movementMarkup(m,true)).join("");
  $("emptyHistory").classList.toggle("hidden", filtered.length > 0);
  $("historyList").classList.toggle("hidden", filtered.length === 0);
}
function renderAccounts(){
  $("accountsList").innerHTML = ACCOUNTS.map(a => `<div class="account-row"><div class="account-icon ${a.style}">${a.icon}</div><div class="account-meta"><strong>${a.name}</strong><small>${a.detail}</small></div><div class="account-balance">${money(balanceOf(a.id))}</div></div>`).join("");
}
function renderChart(list){
  const sums = {}; list.filter(m => m.type === "expense").forEach(m => sums[m.category] = (sums[m.category] || 0) + m.amount);
  const entries = Object.entries(sums).sort((a,b) => b[1] - a[1]);
  const total = entries.reduce((s,e) => s + e[1], 0);
  $("categoryLegend").innerHTML = entries.map(([name,value],i) => `<div class="legend-row"><span class="legend-dot" style="background:${COLORS[i % COLORS.length]}"></span><span>${escapeHtml(name)}</span><small>${(value/(total||1)*100).toFixed(1)}%</small><strong>${money(value)}</strong></div>`).join("") || `<p class="muted small">No hay gastos registrados en este mes.</p>`;
  if(chart){ chart.destroy(); chart = null; }
  if(window.Chart){
    chart = new Chart($("expenseChart"), {type:"doughnut", data:{labels:entries.map(e => e[0]), datasets:[{data:entries.map(e => e[1]), backgroundColor:COLORS, borderWidth:0, hoverOffset:5}]}, options:{responsive:true, maintainAspectRatio:false, cutout:"72%", plugins:{legend:{display:false}, tooltip:{callbacks:{label:c => `${c.label}: ${money(c.raw)}`}}}}});
  }
  $("reportInsight").textContent = total ? `Tu categoría con mayor gasto es ${entries[0][0]} (${(entries[0][1]/total*100).toFixed(1)} %).` : "Registra tus gastos para descubrir en qué utilizas tu dinero.";
}

// Navegación y botón "atrás" de Android
function navigate(view, push = true){
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${view}`));
  document.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  if(push && view !== "home") history.pushState({view}, "");
  window.scrollTo(0,0); render();
}
function currentView(){ return document.querySelector(".view.active").id.replace("view-",""); }
function openDialog(d){ d.showModal(); history.pushState({dlg:1}, ""); }
function closeDialogs(){ document.querySelectorAll("dialog[open]").forEach(d => d.close()); }
window.addEventListener("popstate", () => {
  if(document.querySelector("dialog[open]")) closeDialogs();
  else if(!$("mainApp").classList.contains("hidden") && currentView() !== "home") navigate("home", false);
});

function showApp(){ $("welcome").classList.add("hidden"); $("mainApp").classList.remove("hidden"); render(); }
function start(){
  state.name = $("nameInput").value.trim(); state.started = true; saveState(); showApp();
  if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

function openMovement(type = "income"){
  movementType = type; $("movementForm").reset(); $("date").value = today(); $("movementError").textContent = "";
  $("movementTitle").textContent = type === "income" ? "Registrar ingreso" : "Registrar gasto";
  document.querySelectorAll("#typeSelector button").forEach(b => b.classList.toggle("selected", b.dataset.type === type));
  $("account").innerHTML = '<option value="">Selecciona una cuenta</option>' + ACCOUNTS.map(a => `<option value="${a.id}">${a.name} · ${money(balanceOf(a.id))}</option>`).join("");
  fillCategories(); openDialog($("movementDialog"));
}
function fillCategories(){
  const cats = movementType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  $("category").innerHTML = '<option value="">Selecciona una categoría</option>' + cats.map(c => `<option>${c}</option>`).join("");
}
function openTransfer(){
  $("transferForm").reset(); $("transferError").textContent = "";
  const opts = ACCOUNTS.map(a => `<option value="${a.id}">${a.name}</option>`).join("");
  $("fromAccount").innerHTML = opts; $("toAccount").innerHTML = opts;
  $("fromAccount").value = "cash"; $("toAccount").value = "yape"; updateTransferNotes();
  openDialog($("transferDialog"));
}
function updateTransferNotes(){
  const from = account($("fromAccount").value), to = account($("toAccount").value);
  $("fromAvailable").textContent = from ? `Disponible: ${money(balanceOf(from.id))}` : "";
  $("toAvailable").textContent = to ? `Saldo actual: ${money(balanceOf(to.id))}` : "";
}
function showSuccess(title, text, details){
  $("successTitle").textContent = title; $("successText").textContent = text; $("successDetails").innerHTML = details; openDialog($("successDialog"));
}

function submitMovement(e){
  e.preventDefault();
  const amount = toCents($("amount").value), accountId = $("account").value, category = $("category").value, date = $("date").value, description = $("description").value.trim(), err = $("movementError");
  err.textContent = "";
  if(!Number.isFinite(amount) || amount <= 0){ err.textContent = "Ingresa un importe mayor que cero."; return; }
  if(!accountId || !category || !date){ err.textContent = "Completa todos los campos obligatorios."; return; }
  const acc = account(accountId), available = balanceOf(accountId);
  if(movementType === "expense" && amount > available){ err.textContent = `Saldo insuficiente. Disponible: ${money(available)}.`; return; }
  const m = {id:newId(), type:movementType, amount, account:accountId, category, description:description || category, date, createdAt:new Date().toISOString()};
  state.movements.push(m); saveState(); closeDialogs(); render();
  showSuccess("¡Movimiento registrado!", "Tu registro se guardó correctamente.", `<strong>${typeLabel(m.type)}</strong><br>${escapeHtml(m.description)}<br>${escapeHtml(acc.name)} · ${dateLabel(date)}<br><strong>${typeSign(m)} ${money(amount)}</strong>`);
}
function submitTransfer(e){
  e.preventDefault();
  const fromId = $("fromAccount").value, toId = $("toAccount").value, amount = toCents($("transferAmount").value), desc = $("transferDescription").value.trim(), err = $("transferError");
  err.textContent = "";
  if(fromId === toId){ err.textContent = "Selecciona dos cuentas diferentes."; return; }
  if(!Number.isFinite(amount) || amount <= 0){ err.textContent = "Ingresa un importe mayor que cero."; return; }
  const from = account(fromId), to = account(toId), available = balanceOf(fromId);
  if(amount > available){ err.textContent = `Saldo insuficiente. Disponible: ${money(available)}.`; return; }
  state.movements.push({id:newId(), type:"transfer", amount, from:fromId, to:toId, description:desc || "Transferencia entre cuentas", category:"Transferencia", date:today(), createdAt:new Date().toISOString()});
  saveState(); closeDialogs(); render();
  showSuccess("¡Transferencia realizada!", "El dinero se movió correctamente entre tus cuentas.", `<strong>${escapeHtml(from.name)} → ${escapeHtml(to.name)}</strong><br>${escapeHtml(desc || "Transferencia entre cuentas")}<br><strong>${money(amount)}</strong><br>Tu saldo total no ha cambiado.`);
}
function deleteMovement(id){
  const rest = state.movements.filter(m => m.id !== id);
  if(ACCOUNTS.some(a => balanceOf(a.id, rest) < 0)){ showToast("No se puede eliminar: dejaría una cuenta en negativo."); return; }
  if(!confirm("¿Eliminar este movimiento? Los saldos se recalcularán.")) return;
  state.movements = rest; saveState(); render(); showToast("Movimiento eliminado.");
}

async function exportBackup(){
  const file = new File([JSON.stringify(state, null, 2)], "OrdenaTusGastos-respaldo.json", {type:"application/json"});
  if(navigator.canShare && navigator.canShare({files:[file]})){
    try{ await navigator.share({files:[file], title:"Respaldo de OrdenaTusGastos"}); return; }
    catch(e){ if(e.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(file), a = document.createElement("a");
  a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Copia de seguridad descargada.");
}
function importBackup(file){
  if(!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try{
      const data = JSON.parse(reader.result);
      if(!validState(data)) throw new Error("formato");
      if(!confirm(`Se reemplazarán tus datos actuales por la copia (${data.movements.length} movimientos). ¿Continuar?`)) return;
      state = {name:String(data.name || ""), started:true, movements:data.movements};
      saveState(); closeDialogs(); render(); showToast("Copia importada correctamente.");
    }catch(e){ showToast("El archivo no es una copia válida (se necesita una copia de esta versión)."); }
  };
  reader.readAsText(file); $("importFile").value = "";
}
function resetData(){
  if(!confirm("¿Borrar todos tus datos? Se eliminarán todos los movimientos y todas las cuentas volverán a S/ 0.00.")) return;
  const name = state.name; state = freshState(); state.name = name; state.started = true; saveState(); closeDialogs(); render(); showToast("Datos borrados.");
}
function changeName(){
  const n = prompt("¿Cómo quieres que te llamemos?", state.name);
  if(n === null) return; state.name = n.trim().slice(0,24); saveState(); closeDialogs(); render();
}

$("startBtn").addEventListener("click", start);
$("nameInput").addEventListener("keydown", e => { if(e.key === "Enter") start(); });
document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => navigate(b.dataset.view)));
document.querySelectorAll("[data-action]").forEach(b => b.addEventListener("click", () => b.dataset.action === "transfer" ? openTransfer() : openMovement(b.dataset.action)));
$("fabAdd").addEventListener("click", () => openMovement("expense"));
$("movementForm").addEventListener("submit", submitMovement);
$("transferForm").addEventListener("submit", submitTransfer);
document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => history.state && history.state.dlg ? history.back() : closeDialogs()));
document.querySelectorAll("#typeSelector button").forEach(b => b.addEventListener("click", () => {
  movementType = b.dataset.type; document.querySelectorAll("#typeSelector button").forEach(x => x.classList.toggle("selected", x === b));
  $("movementTitle").textContent = movementType === "income" ? "Registrar ingreso" : "Registrar gasto"; fillCategories();
}));
$("fromAccount").addEventListener("change", updateTransferNotes); $("toAccount").addEventListener("change", updateTransferNotes);
$("historyFilters").addEventListener("click", e => {
  const b = e.target.closest("[data-filter]"); if(!b) return;
  historyFilter = b.dataset.filter; document.querySelectorAll(".filter-pill").forEach(x => x.classList.toggle("selected", x === b)); renderMovements();
});
$("historyList").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if(b) deleteMovement(b.dataset.del); });
$("prevMonth").addEventListener("click", () => { reportMonth = shiftMonth(reportMonth, -1); render(); });
$("nextMonth").addEventListener("click", () => { if(reportMonth < today().slice(0,7)){ reportMonth = shiftMonth(reportMonth, 1); render(); } });
$("successDone").addEventListener("click", () => { closeDialogs(); navigate("home", false); });
$("successHistory").addEventListener("click", () => { closeDialogs(); navigate("history"); });
$("settingsBtn").addEventListener("click", () => openDialog($("settingsDialog")));
$("exportBtn").addEventListener("click", exportBackup);
$("importBtn").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", e => importBackup(e.target.files[0]));
$("resetBtn").addEventListener("click", resetData);
$("nameBtn").addEventListener("click", changeName);
document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", e => { if(e.target === d) d.close(); }));

if(state.started) showApp();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("service-worker.js").catch(() => {});
