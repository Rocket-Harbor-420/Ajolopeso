const config = window.AJOLOPESO_DASHBOARD_CONFIG || {};
const apiBaseUrl = String(config.apiBaseUrl || location.origin).replace(/\/$/, "");
const checkoutBaseUrl = String(config.checkoutBaseUrl || "");
let session = null;
let offset = 0;
let accessKeyOffset = 0;
let activeOrderFilters = {};
const limit = 25;
const accessKeyLimit = 25;

function message(selector, value, error = false) {
  const el = document.querySelector(selector);
  el.textContent = value;
  el.classList.toggle("error", error);
}

async function request(path, options = {}) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    credentials: "same-origin",
    headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...options.headers },
    cache: "no-store",
  });
  const body = response.headers.get("content-type")?.includes("json") ? await response.json() : await response.text();
  if (!response.ok) {
    const error = new Error(body?.error || `La solicitud falló (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return body;
}

function showDashboardLoadError(error, initialSessionCheck = false) {
  if (initialSessionCheck && error?.status === 401 && document.querySelector("#dashboard").hidden) return;
  if (document.querySelector("#dashboard").hidden) {
    const text = initialSessionCheck
      ? "No se pudo validar la sesión. Comprueba la conexión con el API e inténtalo de nuevo."
      : error?.message || "No se pudo validar el acceso. Comprueba la conexión con el API e inténtalo de nuevo.";
    message("#login-message", text, true);
  } else {
    message("#order-message", "No se pudieron cargar los datos del comercio. Actualiza la página o vuelve a iniciar sesión.", true);
  }
}

function amountToAtomic(display, decimals) {
  const value = display.trim();
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Escribe un importe decimal válido.");
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals) throw new Error(`Este activo admite hasta ${decimals} decimales.`);
  const atomic = BigInt(whole) * (10n ** BigInt(decimals)) + BigInt(fraction.padEnd(decimals, "0") || "0");
  if (atomic <= 0n) throw new Error("El importe debe ser mayor que cero.");
  return atomic.toString();
}

function checkoutLink(order) {
  if (!/^https:\/\//i.test(checkoutBaseUrl)) throw new Error("Configura la URL HTTPS del checkout antes de crear órdenes.");
  const link = new URL(checkoutBaseUrl);
  link.hash = new URLSearchParams({ orderId: order.id, token: order.customerToken }).toString();
  return link.toString();
}

async function loadOrders() {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset), ...activeOrderFilters });
  const data = await request(`/v1/merchant/orders?${params}`);
  const tbody = document.querySelector("#orders");
  tbody.replaceChildren();
  for (const order of data.orders) {
    const row = document.createElement("tr");
    const values = [new Date(order.createdAt).toLocaleString(), order.status, order.tokenDecimals == null ? order.amountAtomic : `${amountToDisplay(order.amountAtomic, order.tokenDecimals)} ${order.tokenSymbol || ""}`, order.networkName || order.chainId];
    for (const value of values) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    const tx = document.createElement("td");
    if (order.transactionHash && Number(order.chainId) === 8453) {
      const link = document.createElement("a");
      link.href = `https://basescan.org/tx/${order.transactionHash}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${order.transactionHash.slice(0, 10)}…`;
      tx.append(link);
    } else tx.textContent = order.transactionHash || "—";
    row.append(tx);
    const action = document.createElement("td");
    const role = session?.merchant?.accessRole || "owner";
    if (order.status === "pending" && !order.submittedTransactionHash) {
      if (["owner", "operator"].includes(role)) {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "secondary";
        cancel.textContent = "Cancelar";
        cancel.addEventListener("click", async () => {
          const accepted = window.confirm("¿Cancelar esta orden? La cancelación impide conciliarla en el panel, pero no puede revertir una transferencia que el comprador ya haya enviado. Un pago tardío requerirá revisión manual.");
          if (!accepted) return;
          cancel.disabled = true;
          try {
            const result = await request(`/v1/merchant/orders/${encodeURIComponent(order.id)}/cancel`, { method: "POST" });
            message("#order-message", result.replayed ? "La orden ya estaba cancelada." : "Orden cancelada. Revisa manualmente cualquier transferencia tardía.");
            await loadOrders();
          } catch (error) {
            message("#order-message", error.message, true);
            cancel.disabled = false;
          }
        });
        action.append(cancel);
      } else action.textContent = "Solo lectura";
    } else if (order.status === "confirmed") {
      if (["owner", "finance"].includes(role)) {
        const refund = document.createElement("button");
        refund.type = "button";
        refund.className = "secondary";
        refund.textContent = "Devolver";
        refund.disabled = !order.payerAddress || order.tokenDecimals == null;
        refund.title = !order.payerAddress ? "No se registró el pagador original de esta orden" : order.tokenDecimals == null ? "No hay decimales configurados para mostrar el importe" : "Crear una devolución parcial o total";
        refund.addEventListener("click", () => createRefund(order).catch((error) => message("#order-message", error.message, true)));
        action.append(refund);
      }
      const history = document.createElement("button");
      history.type = "button";
      history.className = "quiet";
      history.textContent = "Devoluciones";
      history.addEventListener("click", () => showRefundHistory(order).catch((error) => message("#order-message", error.message, true)));
      action.append(history);
    } else action.textContent = "—";
    row.append(action);
    tbody.append(row);
  }
  document.querySelector("#page-label").textContent = `${data.total ? offset + 1 : 0}–${Math.min(offset + data.orders.length, data.total)} de ${data.total}`;
  document.querySelector("#previous").disabled = offset === 0;
  document.querySelector("#next").disabled = data.nextOffset === null;
  const exportParams = new URLSearchParams({ format: "csv", limit: String(limit), offset: String(offset), ...activeOrderFilters });
  document.querySelector("#export-csv").href = `${apiBaseUrl}/v1/merchant/orders?${exportParams}`;
}

function element(tag, text, className = "") {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function refundTransferData(recipient, amountAtomic) {
  return `0xa9059cbb${recipient.slice(2).toLowerCase().padStart(64, "0")}${BigInt(amountAtomic).toString(16).padStart(64, "0")}`;
}

async function createRefund(order) {
  if (!order.payerAddress) throw new Error("No se registró el pagador original de esta orden; no se puede preparar una devolución automática.");
  if (order.tokenDecimals == null) throw new Error("No están configurados los decimales de este token para mostrar el importe; usa el API con amountAtomic o configura el activo antes.");
  const rawAmount = window.prompt(`Importe de devolución en ${order.tokenSymbol || "token"} (máximo ${amountToDisplay(order.amountAtomic, order.tokenDecimals)}):`, amountToDisplay(order.amountAtomic, order.tokenDecimals));
  if (rawAmount == null) return;
  const amountAtomic = amountToAtomic(rawAmount, Number(order.tokenDecimals));
  const provider = window.ethereum;
  if (!provider?.request) throw new Error("Conecta una cartera EVM compatible antes de crear la devolución.");
  const accounts = await provider.request({ method: "eth_requestAccounts" });
  const from = accounts?.[0];
  if (!/^0x[0-9a-fA-F]{40}$/.test(from || "")) throw new Error("La cartera no devolvió una dirección válida.");
  const targetChain = `0x${Number(order.chainId).toString(16)}`;
  const activeChain = await provider.request({ method: "eth_chainId" });
  if (BigInt(activeChain) !== BigInt(order.chainId)) {
    if (!window.confirm(`La cartera debe cambiar a ${order.networkName}. ¿Solicitar el cambio de red?`)) return;
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: targetChain }] });
  }
  const intent = await request(`/v1/merchant/orders/${encodeURIComponent(order.id)}/refunds`, {
    method: "POST",
    body: JSON.stringify({ amountAtomic }),
  });
  const displayAmount = `${amountToDisplay(intent.amountAtomic, Number(order.tokenDecimals))} ${order.tokenSymbol || "token"}`;
  const accepted = window.confirm(`Se enviará ${displayAmount} desde ${from} a ${intent.recipient} en ${order.networkName}. Es una transferencia irreversible; la API no puede revertirla. La cartera mostrará los detalles para que los verifiques. ¿Continuar?`);
  if (!accepted) {
    await request(`/v1/merchant/refunds/${encodeURIComponent(intent.id)}`, { method: "DELETE" });
    message("#order-message", "Reserva de devolución cancelada; no se envió ninguna transferencia.");
    return;
  }
  let transactionHash;
  try {
    transactionHash = await provider.request({
      method: "eth_sendTransaction",
      params: [{ from, to: intent.tokenAddress, value: "0x0", data: refundTransferData(intent.recipient, intent.amountAtomic) }],
    });
  } catch (error) {
    if (error?.code === 4001) {
      await request(`/v1/merchant/refunds/${encodeURIComponent(intent.id)}`, { method: "DELETE" }).catch(() => {});
      throw new Error("La cartera rechazó la transferencia; la reserva se canceló si todavía no se había enviado.");
    }
    throw new Error("No se confirmó el resultado de la cartera. Revisa la cartera y no vuelvas a enviar hasta comprobar si se emitió una transacción.");
  }
  try {
    const verified = await request(`/v1/merchant/refunds/${encodeURIComponent(intent.id)}/transactions`, {
      method: "POST",
      body: JSON.stringify({ transactionHash }),
    });
    message("#order-message", verified.status === "confirmed" ? "Devolución confirmada y conciliada en cadena." : `Transferencia enviada; conciliación pendiente. Hash: ${transactionHash}`);
  } catch (error) {
    message("#order-message", `Transferencia solicitada a la cartera (hash ${transactionHash}), pero falta verificarla: ${error.message}. No vuelvas a enviar; abre Devoluciones y vuelve a consultar el mismo hash.`, true);
  }
  await showRefundHistory(order);
}

async function showRefundHistory(order) {
  const dialog = document.querySelector("#refund-dialog");
  const showAmount = (value) => order.tokenDecimals == null ? value : amountToDisplay(value, Number(order.tokenDecimals));
  document.querySelector("#refund-dialog-order").textContent = `Orden ${order.id} · ${order.networkName} · ${showAmount(order.amountAtomic)} ${order.tokenSymbol || "token"}`;
  const body = document.querySelector("#refund-rows");
  body.replaceChildren();
  document.querySelector("#refund-dialog-message").textContent = "Cargando…";
  if (!dialog.open) dialog.showModal();
  const data = await request(`/v1/merchant/orders/${encodeURIComponent(order.id)}/refunds`);
  body.replaceChildren();
  document.querySelector("#refund-dialog-message").textContent = data.refunds.length ? "Las transferencias solo se marcan confirmadas tras comprobar sus recibos y confirmaciones." : "No hay devoluciones registradas para esta orden.";
  for (const refund of data.refunds) {
    const row = document.createElement("tr");
    for (const value of [new Date(refund.createdAt).toLocaleString(), refund.status, `${showAmount(refund.amountAtomic)} ${order.tokenSymbol || "token"}`, refund.recipient, refund.transactionHash || refund.submittedTransactionHash || "—"]) row.append(element("td", value));
    const action = document.createElement("td");
    const canManageRefunds = ["owner", "finance"].includes(session?.merchant?.accessRole || "owner");
    if (!canManageRefunds) action.textContent = "Solo lectura";
    else if (refund.status === "pending" && !refund.submittedTransactionHash) {
      const cancel = element("button", "Liberar reserva", "quiet");
      cancel.type = "button";
      cancel.addEventListener("click", async () => {
        const accepted = window.confirm("Cancelar esta reserva de devolución? Solo es posible antes de enviar una transacción.");
        if (!accepted) return;
        try {
          await request(`/v1/merchant/refunds/${encodeURIComponent(refund.id)}`, { method: "DELETE" });
          await showRefundHistory(order);
        } catch (error) { message("#refund-dialog-message", error.message, true); }
      });
      action.append(cancel);
    } else if (refund.status === "pending" && refund.submittedTransactionHash) {
      const verify = element("button", "Verificar", "secondary");
      verify.type = "button";
      verify.addEventListener("click", async () => {
        verify.disabled = true;
        try {
          const result = await request(`/v1/merchant/refunds/${encodeURIComponent(refund.id)}/transactions`, {
            method: "POST",
            body: JSON.stringify({ transactionHash: refund.submittedTransactionHash }),
          });
          message("#refund-dialog-message", result.status === "confirmed" ? "Devolución confirmada." : "La devolución sigue pendiente de indexación o confirmaciones.");
          await showRefundHistory(order);
        } catch (error) {
          message("#refund-dialog-message", `No se pudo confirmar todavía: ${error.message}`, true);
          verify.disabled = false;
        }
      });
      action.append(verify);
    }
    else action.textContent = "—";
    row.append(action);
    body.append(row);
  }
}

async function loadWebhookDeliveries(endpointId, container, status = "") {
  container.replaceChildren(element("p", "Cargando historial…", "muted"));
  try {
    const params = new URLSearchParams({ limit: "20", offset: "0" });
    if (status) params.set("status", status);
    const data = await request(`/v1/merchant/webhooks/${encodeURIComponent(endpointId)}/deliveries?${params}`);
    container.replaceChildren();
    const summary = element("p", `${data.total} entrega(s)${status ? ` · filtro: ${status}` : " · recientes"}`, "muted");
    container.append(summary);
    if (!data.deliveries.length) {
      container.append(element("p", "No hay entregas para este filtro.", "muted"));
      return;
    }
    const table = document.createElement("table");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const title of ["Creada", "Evento", "Estado", "Intentos", "Último resultado", "Acción"]) headRow.append(element("th", title));
    head.append(headRow);
    const body = document.createElement("tbody");
    for (const delivery of data.deliveries) {
      const row = document.createElement("tr");
      for (const value of [new Date(delivery.createdAt).toLocaleString(), delivery.eventType, delivery.status, `${delivery.attempts} automáticos / ${delivery.manualRetries} manuales`, [delivery.lastHttpStatus, delivery.lastErrorCode].filter(Boolean).join(" · ") || "—"]) row.append(element("td", value));
      const action = document.createElement("td");
      if (delivery.status === "dead" && data.endpointActive) {
        if (["owner", "operator"].includes(session?.merchant?.accessRole || "owner")) {
          const retry = element("button", "Reintentar", "secondary");
          retry.type = "button";
          retry.addEventListener("click", async () => {
          if (!window.confirm("Se enviará de nuevo el mismo evento al comercio. El receptor debe deduplicar por el ID estable del evento. ¿Continuar?")) return;
          retry.disabled = true;
          try {
            await request(`/v1/merchant/webhooks/${encodeURIComponent(endpointId)}/deliveries/${encodeURIComponent(delivery.id)}/retry`, { method: "POST" });
            message("#webhook-message", "Entrega puesta de nuevo en cola.");
            await loadWebhooks();
          } catch (error) { message("#webhook-message", error.message, true); retry.disabled = false; }
          });
          action.append(retry);
        } else action.textContent = "Solo lectura";
      } else action.textContent = "—";
      row.append(action);
      body.append(row);
    }
    table.append(head, body);
    container.append(table);
  } catch (error) {
    container.replaceChildren(element("p", error.message, "notice error"));
  }
}

async function loadWebhooks() {
  const list = document.querySelector("#webhook-endpoints");
  list.replaceChildren(element("p", "Cargando destinos…", "muted"));
  try {
    const { endpoints } = await request("/v1/merchant/webhooks");
    list.replaceChildren();
    if (!endpoints.length) {
      list.append(element("p", "No hay destinos de webhook configurados.", "muted"));
      return;
    }
    for (const endpoint of endpoints) {
      const card = element("article", null, "webhook-card");
      const top = element("div", null, "webhook-head");
      const details = document.createElement("div");
      details.append(element("strong", endpoint.host), element("p", `${endpoint.eventTypes.join(", ")} · ${endpoint.active ? "Activo" : "Desactivado"} · creado ${new Date(endpoint.createdAt).toLocaleString()}`, "muted"));
      top.append(details);
      if (endpoint.active && (session?.merchant?.accessRole || "owner") === "owner") {
        const deactivate = element("button", "Desactivar", "quiet danger");
        deactivate.type = "button";
        deactivate.addEventListener("click", async () => {
          if (!window.confirm(`¿Desactivar el webhook de ${endpoint.host}? Las entregas pendientes se detendrán; una solicitud ya en curso podría completarse.`)) return;
          deactivate.disabled = true;
          try {
            const result = await request(`/v1/merchant/webhooks/${encodeURIComponent(endpoint.id)}`, { method: "DELETE" });
            message("#webhook-message", `Destino desactivado. ${result.stoppedDeliveries} entrega(s) en cola detenidas.`);
            await loadWebhooks();
          } catch (error) { message("#webhook-message", error.message, true); deactivate.disabled = false; }
        });
        top.append(deactivate);
      }
      card.append(top);
      const controls = element("div", null, "delivery-controls");
      const label = element("label", "Filtrar entregas");
      const select = document.createElement("select");
      for (const [value, title] of [["", "Todas"], ["pending", "Pendientes"], ["delivered", "Entregadas"], ["dead", "Fallidas"]]) {
        const option = element("option", title);
        option.value = value;
        select.append(option);
      }
      label.append(select);
      controls.append(label);
      const history = element("div", null, "webhook-history");
      select.addEventListener("change", () => loadWebhookDeliveries(endpoint.id, history, select.value));
      card.append(controls, history);
      list.append(card);
      await loadWebhookDeliveries(endpoint.id, history);
    }
  } catch (error) {
    list.replaceChildren(element("p", error.message, "notice error"));
  }
}

async function loadSecurityAudit() {
  const list = document.querySelector("#security-audit-events");
  list.replaceChildren(element("p", "Cargando historial…", "muted"));
  try {
    const { events, total } = await request("/v1/merchant/security/audit?limit=50&offset=0");
    list.replaceChildren();
    if (!events.length) list.append(element("p", "No hay eventos de seguridad registrados.", "muted"));
    for (const event of events) {
      const title = event.category === "access_key"
        ? `Clave de acceso ${event.action === "created" ? "creada" : "revocada"}`
        : event.category === "api_key" ? "Clave principal del comercio rotada"
          : `Sesión ${event.action === "created" ? "creada" : event.action === "revoked_all" ? "revocada (todas)" : "revocada"}`;
      const detail = [event.label, event.role, event.createdAt ? new Date(event.createdAt).toLocaleString() : ""].filter(Boolean).join(" · ");
      list.append(element("article", null, "webhook-card"));
      const card = list.lastElementChild;
      card.append(element("strong", title), element("p", detail || "Sin metadatos adicionales", "muted"));
    }
    message("#security-audit-message", `${events.length} de ${total} evento(s) recientes.`);
  } catch (error) {
    list.replaceChildren(element("p", error.message, "notice error"));
  }
}

async function loadAccessKeys() {
  const list = document.querySelector("#access-key-list");
  list.replaceChildren(element("p", "Cargando claves…", "muted"));
  try {
    const { accessKeys, total, nextOffset } = await request(`/v1/merchant/access-keys?limit=${accessKeyLimit}&offset=${accessKeyOffset}`);
    if (!accessKeys.length && accessKeyOffset > 0 && accessKeyOffset >= total) {
      accessKeyOffset = Math.max(0, Math.floor((Math.max(total, 1) - 1) / accessKeyLimit) * accessKeyLimit);
      return await loadAccessKeys();
    }
    list.replaceChildren();
    if (!accessKeys.length) list.append(element("p", "Aún no hay claves de equipo.", "muted"));
    const roleNames = { operator: "Operación", finance: "Finanzas", viewer: "Solo lectura" };
    for (const key of accessKeys) {
      const card = element("article", null, "webhook-card");
      const head = element("div", null, "webhook-head");
      const metadata = document.createElement("div");
      const status = key.revokedAt ? "Revocada" : "Activa";
      const detail = `${roleNames[key.role] || key.role} · ${status} · creada ${key.createdAt ? new Date(key.createdAt).toLocaleString() : "fecha no disponible"}${key.revokedAt ? ` · revocada ${new Date(key.revokedAt).toLocaleString()}` : ""}`;
      metadata.append(element("strong", key.label), element("p", detail, "muted"));
      head.append(metadata);
      if (!key.revokedAt) {
        const revoke = element("button", "Revocar", "quiet danger");
        revoke.type = "button";
        revoke.addEventListener("click", async () => {
          if (!window.confirm(`¿Revocar la clave “${key.label}”? Las sesiones creadas con ella se cerrarán inmediatamente.`)) return;
          revoke.disabled = true;
          try {
            const result = await request(`/v1/merchant/access-keys/${encodeURIComponent(key.id)}`, { method: "DELETE" });
            message("#access-key-message", `Clave revocada. ${result.revokedSessions} sesión(es) cerradas.`);
            await loadAccessKeys();
            await loadSecurityAudit();
          } catch (error) { message("#access-key-message", error.message, true); revoke.disabled = false; }
        });
        head.append(revoke);
      }
      card.append(head);
      list.append(card);
    }
    document.querySelector("#access-key-page-label").textContent = `${total ? accessKeyOffset + 1 : 0}–${Math.min(accessKeyOffset + accessKeys.length, total)} de ${total}`;
    document.querySelector("#access-key-previous").disabled = accessKeyOffset === 0;
    document.querySelector("#access-key-next").disabled = nextOffset === null;
    message("#access-key-message", `${accessKeys.length} clave(s) en esta página.`);
  } catch (error) { list.replaceChildren(element("p", error.message, "notice error")); }
}

function startOfUtcDay(value) {
  return value ? `${value}T00:00:00.000Z` : "";
}

function startOfNextUtcDay(value) {
  if (!value) return "";
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString();
}

function amountToDisplay(amountAtomic, decimals) {
  const amount = BigInt(amountAtomic);
  const divisor = 10n ** BigInt(decimals);
  const whole = amount / divisor;
  const fraction = (amount % divisor).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

async function showDashboard() {
  session = await request("/v1/merchant/session");
  document.querySelector("#login-panel").hidden = true;
  document.querySelector("#dashboard").hidden = false;
  document.querySelector("#logout").hidden = false;
  document.querySelector("#revoke-sessions").hidden = false;
  document.querySelector("#merchant-name").textContent = session.merchant.name;
  const accessRole = session.merchant.accessRole || "owner";
  const roleNames = { owner: "Propietario · control total", operator: "Operación · órdenes y webhooks", finance: "Finanzas · devoluciones", viewer: "Solo lectura" };
  document.querySelector("#access-role").textContent = roleNames[accessRole] || "Acceso restringido";
  document.querySelector("#revoke-sessions").hidden = accessRole !== "owner";
  document.querySelector("#security-audit-panel").hidden = accessRole !== "owner";
  document.querySelector("#access-keys-panel").hidden = accessRole !== "owner";
  document.querySelector("#network-badge").textContent = `${session.networkName} · ${session.tokenSymbol || "token no identificado"}`;
  const supported = Number(session.chainId) === 8453 && session.tokenSymbol === "USDC" && Number(session.tokenDecimals) === 6 && session.environment === "production";
  const configured = /^https:\/\//i.test(checkoutBaseUrl);
  document.querySelector("#create-order").disabled = !supported || !configured || !["owner", "operator"].includes(accessRole);
  document.querySelector("#setup-message").textContent = supported
    ? (configured ? (["owner", "operator"].includes(accessRole) ? "Base mainnet · USDC nativo · importe exacto · link de pago con alcance limitado." : "Tu rol puede consultar órdenes, pero no crear nuevas.") : "Configura primero checkoutBaseUrl en dashboard-config.js con la URL HTTPS publicada del checkout.")
    : "La creación visual de órdenes está habilitada solo para Base mainnet con USDC nativo. Las demás redes necesitan su propio checkout configurado.";
  await loadOrders();
  await loadWebhooks();
  if (accessRole === "owner") await loadSecurityAudit();
  if (accessRole === "owner") await loadAccessKeys();
}

document.querySelector("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const field = document.querySelector("#api-key");
  const apiKey = field.value;
  field.value = "";
  message("#login-message", "Verificando acceso…");
  try {
    await request("/v1/merchant/session", { method: "POST", body: JSON.stringify({ apiKey }) });
    await showDashboard();
  } catch (error) { showDashboardLoadError(error); }
});

document.querySelector("#order-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const amountAtomic = amountToAtomic(document.querySelector("#amount").value, Number(session.tokenDecimals));
    const expectedPayer = document.querySelector("#payer").value.trim() || null;
    if (expectedPayer && !/^0x[0-9a-fA-F]{40}$/.test(expectedPayer)) throw new Error("La dirección pagadora debe ser una dirección EVM válida.");
    const order = await request("/v1/merchant/orders", {
      method: "POST",
      headers: { "idempotency-key": `dashboard-${crypto.randomUUID()}` },
      body: JSON.stringify({ amountAtomic, expectedPayer, ttlSeconds: 900 }),
    });
    const link = checkoutLink(order);
    document.querySelector("#link-value").textContent = link;
    document.querySelector("#new-link").hidden = false;
    message("#order-message", "Orden creada. Comparte el enlace con el comprador.");
    await loadOrders();
  } catch (error) { message("#order-message", error.message, true); }
});

document.querySelector("#copy-link").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(document.querySelector("#link-value").textContent); message("#order-message", "Enlace copiado."); }
  catch { message("#order-message", "No se pudo copiar el enlace.", true); }
});

document.querySelector("#order-filters").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = document.querySelector("#filter-status").value;
  const orderId = document.querySelector("#filter-order-id").value.trim();
  const from = startOfUtcDay(document.querySelector("#filter-from").value);
  const to = startOfNextUtcDay(document.querySelector("#filter-to").value);
  activeOrderFilters = Object.fromEntries(Object.entries({ status, orderId, from, to }).filter(([, value]) => value));
  offset = 0;
  try { await loadOrders(); message("#order-message", "Filtros aplicados a la lista y al CSV."); }
  catch (error) { message("#order-message", error.message, true); }
});

document.querySelector("#order-filters").addEventListener("reset", () => {
  setTimeout(async () => {
    activeOrderFilters = {};
    offset = 0;
    try { await loadOrders(); message("#order-message", "Filtros limpiados."); }
    catch (error) { message("#order-message", error.message, true); }
  }, 0);
});

document.querySelector("#previous").addEventListener("click", async () => { offset = Math.max(0, offset - limit); await loadOrders().catch((error) => message("#order-message", error.message, true)); });
document.querySelector("#next").addEventListener("click", async () => { offset += limit; await loadOrders().catch((error) => message("#order-message", error.message, true)); });
document.querySelector("#refresh-webhooks").addEventListener("click", async () => { await loadWebhooks(); message("#webhook-message", "Historial actualizado."); });
document.querySelector("#refresh-security-audit").addEventListener("click", loadSecurityAudit);
document.querySelector("#refresh-access-keys").addEventListener("click", loadAccessKeys);
document.querySelector("#access-key-previous").addEventListener("click", async () => { accessKeyOffset = Math.max(0, accessKeyOffset - accessKeyLimit); await loadAccessKeys(); });
document.querySelector("#access-key-next").addEventListener("click", async () => { accessKeyOffset += accessKeyLimit; await loadAccessKeys(); });
document.querySelector("#access-key-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = document.querySelector("#create-access-key");
  submit.disabled = true;
  try {
    const result = await request("/v1/merchant/access-keys", {
      method: "POST",
      body: JSON.stringify({ label: document.querySelector("#access-key-label").value.trim(), role: document.querySelector("#access-key-role").value }),
    });
    document.querySelector("#access-key-label").value = "";
    accessKeyOffset = 0;
    document.querySelector("#new-access-key-value").value = result.apiKey;
    document.querySelector("#access-key-dialog-message").textContent = "";
    document.querySelector("#access-key-dialog").showModal();
    message("#access-key-message", `Clave creada para el rol ${result.accessKey.role}. Guarda la clave antes de cerrar.`);
    await loadAccessKeys();
    await loadSecurityAudit();
  } catch (error) { message("#access-key-message", error.message, true); }
  finally { submit.disabled = false; }
});
document.querySelector("#copy-access-key").addEventListener("click", async () => {
  const value = document.querySelector("#new-access-key-value").value;
  try { await navigator.clipboard.writeText(value); message("#access-key-dialog-message", "Clave copiada al portapapeles."); }
  catch { message("#access-key-dialog-message", "No se pudo copiar. Selecciona y copia la clave manualmente.", true); }
});
document.querySelector("#access-key-dialog").addEventListener("close", () => {
  document.querySelector("#new-access-key-value").value = "";
  document.querySelector("#access-key-dialog-message").textContent = "";
});
document.querySelector("#logout").addEventListener("click", async () => {
  try { await request("/v1/merchant/session", { method: "DELETE" }); } finally { location.reload(); }
});
document.querySelector("#revoke-sessions").addEventListener("click", async () => {
  const accepted = window.confirm("Se cerrarán todas las sesiones activas de este comercio, incluida esta. Tendrás que iniciar sesión de nuevo en cada dispositivo. ¿Continuar?");
  if (!accepted) return;
  const button = document.querySelector("#revoke-sessions");
  button.disabled = true;
  try {
    const result = await request("/v1/merchant/sessions/revoke-all", { method: "POST" });
    document.querySelector("#dashboard").hidden = true;
    document.querySelector("#login-panel").hidden = false;
    document.querySelector("#logout").hidden = true;
    document.querySelector("#revoke-sessions").hidden = true;
    message("#login-message", `${result.revokedSessions} sesión(es) revocada(s).`);
  } catch (error) {
    message("#order-message", error.message, true);
    button.disabled = false;
  }
});

if (new URL(apiBaseUrl).origin !== location.origin) {
  message("#login-message", "El panel debe hospedarse en el mismo origen HTTPS que la API para proteger la cookie de sesión.", true);
  document.querySelector("#login-form button").disabled = true;
} else {
  showDashboard().catch((error) => showDashboardLoadError(error, true));
}
