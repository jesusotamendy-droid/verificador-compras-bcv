const SECRET_KEY = "COTIZABCV_SECRET_2026";
const VENDEDOR_WA = "584148484882";
let tasa = parseFloat(localStorage.getItem("bcv_tasa")) || 0;
let fuenteTasa = localStorage.getItem("bcv_fuente") || "BCV Caché";
let carrito = JSON.parse(localStorage.getItem("carrito_compras")) || [];

function obtenerDeviceId() {
  let id = localStorage.getItem("device_unique_id");
  if (!id) {
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    id = "DEV-" + rand;
    localStorage.setItem("device_unique_id", id);
  }
  return id;
}

function estadoPruebaGratis() {
  let inicio = localStorage.getItem("trial_start");
  if (!inicio) {
    inicio = Date.now().toString();
    localStorage.setItem("trial_start", inicio);
  }
  const transcurrido = Date.now() - parseInt(inicio, 10);
  const tresDias = 3 * 24 * 60 * 60 * 1000;
  const restanteMs = tresDias - transcurrido;
  return { activa: restanteMs > 0, diasRestantes: Math.max(0, Math.ceil(restanteMs / 86400000)) };
}

function abrirModalActivacion() {
  document.getElementById("lockScreen").classList.remove("hidden");
  if (estadoPruebaGratis().activa) document.getElementById("btnVolverPrueba").classList.remove("hidden");
}

function cerrarModalActivacion() {
  if (estadoPruebaGratis().activa) document.getElementById("lockScreen").classList.add("hidden");
}

function pedirActivacionWhatsApp() {
  const devId = obtenerDeviceId();
  const texto = "Hola, quiero activar mi suscripcion mensual de Verificador compras de $ a BCV. Mi ID de dispositivo es: " + devId;
  const url = "https:" + "//api." + "whatsapp" + ".com/send?phone=" + VENDEDOR_WA + "&text=" + encodeURIComponent(texto);
  window.location.href = url;
}

async function pegarClave() {
  try {
    const txt = await navigator.clipboard.readText();
    if (txt) document.getElementById("licenseInput").value = txt.trim();
  } catch (e) {
    alert("Mantén presionado dentro del cuadro y toca Pegar.");
  }
}

async function verificarLicencia() {
  const saved = localStorage.getItem("licencia_activa");
  if (!saved) return false;
  const parts = saved.split("-");
  if (parts.length < 4) return false;
  const hash = parts.pop();
  const exp = parseInt(parts.pop(), 10);
  const devId = parts.join("-");
  if (devId !== obtenerDeviceId()) { localStorage.removeItem("licencia_activa"); return false; }
  if (Date.now() > exp) { alert("Tu suscripción ha vencido. Solicita renovación."); localStorage.removeItem("licencia_activa"); return false; }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(devId + ":" + exp));
  const expected = Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 16).toUpperCase();
  return hash === expected;
}

async function activarLicencia() {
  const val = document.getElementById("licenseInput").value.trim().toUpperCase();
  if (!val) return alert("Pega primero tu clave de activación.");
  localStorage.setItem("licencia_activa", val);
  if (await verificarLicencia()) {
    document.getElementById("lockScreen").classList.add("hidden");
    document.getElementById("trialBanner").classList.add("hidden");
    alert("✅ ¡Suscripción activada para este dispositivo!");
  } else {
    localStorage.removeItem("licencia_activa");
    alert("❌ Clave inválida, vencida o pertenece a otro teléfono.");
  }
}
async function actualizarTasaBCV(avisar) {
  const fuentes = [
    { url: "https://ve.dolarapi.com/v1/dolares/oficial", extraer: d => d?.promedio || d?.venta },
    { url: "https://ve.dolarapi.com/v1/dolares/oficial/ultimo", extraer: d => d?.promedio || d?.venta },
    { url: "https://bcv.today", extraer: d => d?.USD || d?.usd || d?.rates?.USD },
    { url: "https://allorigins.win" + encodeURIComponent("https://www.bancodevenezuela.com/files/tasas/tasas2.json"), extraer: d => parseFloat(String(d?.dolar || d?.USD || "").replace(",", ".")) }
  ];
  for (const f of fuentes) {
    try {
      const ctrl = new AbortController();
      const id = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(f.url, { cache: "no-store", signal: ctrl.signal });
      clearTimeout(id);
      if (!res.ok) continue;
      const data = await res.json();
      const val = parseFloat(f.extraer(data));
      if (!isNaN(val) && val > 1) {
        tasa = val;
        fuenteTasa = "BCV Oficial (" + new Date().toLocaleDateString("es-VE") + ")";
        localStorage.setItem("bcv_tasa", tasa);
        localStorage.setItem("bcv_fuente", fuenteTasa);
        render();
        if (avisar) alert("✅ Tasa BCV actualizada: Bs. " + tasa.toFixed(2));
        return;
      }
    } catch (e) {}
  }
  if (avisar) alert("⚠️ No se pudo conectar con BCV en este momento. Usa el botón Tasa Manual.");
  render();
}

function toggleManual() {
  const box = document.getElementById("manualBox");
  box.classList.toggle("hidden");
  if (!box.classList.contains("hidden")) {
    document.getElementById("manualRateInput").value = tasa || "";
    document.getElementById("manualRateInput").focus();
  }
}

function guardarTasaManual() {
  const val = parseFloat(document.getElementById("manualRateInput").value);
  if (isNaN(val) || val <= 0) return alert("Escribe un monto válido en Bolívares.");
  tasa = val;
  fuenteTasa = "Tasa Manual";
  localStorage.setItem("bcv_tasa", tasa);
  localStorage.setItem("bcv_fuente", fuenteTasa);
  document.getElementById("manualBox").classList.add("hidden");
  render();
}

function agregarProducto() {
  const nombre = document.getElementById("prodName").value.trim();
  const precio = parseFloat(document.getElementById("prodPrice").value);
  const cant = parseInt(document.getElementById("prodQty").value, 10) || 1;
  if (!nombre || isNaN(precio) || precio <= 0) return alert("Escribe el producto y su precio en USD");
  const idx = carrito.findIndex(p => p.nombre.toLowerCase() === nombre.toLowerCase() && p.precio === precio);
  if (idx >= 0) carrito[idx].cant += cant;
  else carrito.push({ nombre, precio, cant });
  document.getElementById("prodName").value = "";
  document.getElementById("prodPrice").value = "";
  document.getElementById("prodQty").value = "1";
  guardarYRender();
}

function cambiarCant(i, delta) {
  carrito[i].cant += delta;
  if (carrito[i].cant <= 0) carrito.splice(i, 1);
  guardarYRender();
}

function resetearCompra() {
  if (!carrito.length) return alert("La lista ya está en cero.");
  if (confirm("¿Seguro que deseas borrar todos los renglones e iniciar una compra desde cero?")) {
    carrito = [];
    guardarYRender();
  }
}

function guardarYRender() {
  localStorage.setItem("carrito_compras", JSON.stringify(carrito));
  render();
}

function render() {
  let totalUsd = 0, totalUds = 0;
  const list = document.getElementById("cartList");
  list.innerHTML = carrito.length ? "" : "<p style='color:#94a3b8;font-size:0.9rem;'>Aún no has anexado productos. Listo para nueva compra.</p>";
  carrito.forEach((p, i) => {
    const sub = p.precio * p.cant;
    totalUsd += sub;
    totalUds += p.cant;
    list.innerHTML += `<div class="item"><div><strong>${p.nombre} · ${p.cant} ${p.cant === 1 ? "ud" : "uds"}</strong><br><small style="color:#94a3b8;">$${p.precio.toFixed(2)} c/u → $${sub.toFixed(2)} / Bs. ${(sub * tasa).toLocaleString("es-VE", {minimumFractionDigits:2, maximumFractionDigits:2})}</small></div><div class="qty-controls"><button class="qty-btn" onclick="cambiarCant(${i}, -1)">-</button><span>${p.cant}</span><button class="qty-btn" onclick="cambiarCant(${i}, 1)">+</button></div></div>`;
  });
  document.getElementById("countBadge").textContent = `${carrito.length} renglones · ${totalUds} uds`;
  document.getElementById("totalUsd").textContent = `$${totalUsd.toFixed(2)}`;
  document.getElementById("totalVes").textContent = `Bs. ${(totalUsd * tasa).toLocaleString("es-VE", {minimumFractionDigits:2, maximumFractionDigits:2})}`;
  document.getElementById("rateInfo").textContent = tasa > 0 ? `${fuenteTasa}: Bs. ${tasa.toFixed(2)}` : "Tasa BCV: Actualizando...";
}

function verEstadoCuenta() {
  if (!carrito.length) return alert("Agrega productos primero.");
  let totalUsd = 0, totalUds = 0;
  let txt = `🧾 *ESTADO DE CUENTA - Verificador compras de $ a BCV*\n📅 ${new Date().toLocaleString("es-VE")}\n\n`;
  carrito.forEach(p => {
    const sub = p.precio * p.cant;
    totalUsd += sub; totalUds += p.cant;
    txt += `• ${p.nombre} (${p.cant} uds x $${p.precio.toFixed(2)}) = $${sub.toFixed(2)}\n`;
  });
  txt += `\n📦 Resumen: ${carrito.length} renglones · ${totalUds} uds\n💱 ${fuenteTasa}: Bs. ${tasa.toFixed(2)}\n💵 *TOTAL USD: $${totalUsd.toFixed(2)}*\n🇻🇪 *TOTAL BS: Bs. ${(totalUsd * tasa).toLocaleString("es-VE", {minimumFractionDigits:2, maximumFractionDigits:2})}*`;
  navigator.clipboard?.writeText(txt);
  if (confirm(txt + "\n\n✅ ¡Copiado al portapapeles!\n\n¿Deseas abrir WhatsApp ahora para enviarlo?")) {
    window.open("https:" + "//wa." + "me/?text=" + encodeURIComponent(txt), "_blank");
  }
}

(async () => {
  document.getElementById("deviceIdDisplay").textContent = obtenerDeviceId();
  if (await verificarLicencia()) {
    document.getElementById("lockScreen").classList.add("hidden");
  } else {
    const est = estadoPruebaGratis();
    if (est.activa) {
      document.getElementById("trialBanner").classList.remove("hidden");
      document.getElementById("trialText").textContent = `🎁 Prueba gratis: ${est.diasRestantes} ${est.diasRestantes === 1 ? "día restante" : "días restantes"}`;
    } else {
      document.getElementById("lockTitle").textContent = "🔒 Prueba de 3 días finalizada";
      document.getElementById("lockScreen").classList.remove("hidden");
    }
  }
  render();
  actualizarTasaBCV(false);
})();
