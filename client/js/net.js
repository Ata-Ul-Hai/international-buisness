/* net.js — WebSocket client with auto-reconnect + seat rejoin (LAN friendly) */
(function () {
  'use strict';
  const listeners = { message: [], open: [], close: [] };
  let ws = null;
  let retries = 0;
  let helloPayload = null;
  let manuallyClosed = false;
  let reconnectTimer = null;

  function connect(payload) {
    helloPayload = payload;
    manuallyClosed = false;
    clearTimeout(reconnectTimer);
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) {
      try { ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null; ws.close(); } catch (e) { /* noop */ }
    }
    openSocket();
  }

  function openSocket() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try { ws = new WebSocket(proto + '//' + location.host + '/ws'); }
    catch (e) { scheduleReconnect(); return; }
    ws.onopen = () => { retries = 0; ws.send(JSON.stringify({ type: 'hello', ...helloPayload })); emit('open'); };
    ws.onmessage = (m) => {
      let data;
      try { data = JSON.parse(m.data); } catch (e) { return; }
      emit('message', data);
    };
    ws.onclose = () => { emit('close'); scheduleReconnect(); };
    ws.onerror = () => { try { ws.close(); } catch (e) { /* noop */ } };
  }

  function scheduleReconnect() {
    if (manuallyClosed || !helloPayload) return;
    retries++;
    const delay = Math.min(1000 * retries, 4000);
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(openSocket, delay);
  }

  function disconnect() {
    manuallyClosed = true;
    helloPayload = null;
    clearTimeout(reconnectTimer);
    if (ws) {
      try {
        ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null;
        ws.close();
      } catch (e) { /* noop */ }
      ws = null;
    }
  }

  function send(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
    return !!(ws && ws.readyState === 1);
  }

  function on(ev, fn) { listeners[ev].push(fn); }
  function emit(ev, data) { listeners[ev].forEach(f => { try { f(data); } catch (e) { console.error(e); } }); }

  window.Net = { connect, disconnect, send, on, get ready() { return !!(ws && ws.readyState === 1); } };
})();
