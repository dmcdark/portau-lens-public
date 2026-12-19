(() => {
  if (window !== window.top || location.origin !== 'https://tauri.localhost') return;
  const call = async (cmd, args) => {
    try {
      return await window.__TAURI_INTERNALS__.invoke(cmd, args);
    } catch (err) {
      throw new Error(String(err));
    }
  };
  // Keep frame transfers binary. WebView2 supplies its own display picker.
  window.portauDesktop = Object.freeze({
    pin: flag => call('pin', { flag }),
    compact: flag => call('compact', { flag }),
    floatOpacity: value => call('float_opacity', { value }),
    saveSample: data => call('save_sample', { data }),
    saveLiveLabel({ id, metadata, png }) {
      const header = new TextEncoder().encode(JSON.stringify({ id, metadata }) + '\n');
      const payload = new Uint8Array(header.length + (png?.byteLength ?? 0));
      payload.set(header);
      if (png) payload.set(new Uint8Array(png), header.length);
      return call('save_live_label', payload);
    }
  });
})();
