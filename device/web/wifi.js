// Real Wi-Fi network setup for Settings → Wi-Fi Network (native WifiSetup.java).
export function installWifi({ os, N, wake }) {
  if (!N || !N.wifiScan) return;

  os.wifiConnectedSsid = N.wifiCurrent() || '';

  os.onWifiScan = () => {
    // make sure the radio is on while choosing a network
    os.wifiState = 'ON';
    N.setWifi(true);
    N.wifiScan();
  };
  os.onWifiConnect = (net, password) => {
    if (net.enterprise) {
      net.connecting = false;
      os.showToast('不支援企業版 Wi-Fi（802.1X）', 2200);
      return;
    }
    N.wifiConnect(net.ssid, password == null ? null : String(password));
  };
  os.onWifiForget = (net) => N.wifiForget(net.ssid);

  Object.assign(window.R1, {
    onWifiList(json) {
      let list = [];
      try { list = JSON.parse(json); } catch (e) { /* ignore */ }
      // keep "connecting" flags across rescans
      const busy = new Set(os.wifiNetworks.filter((n) => n.connecting).map((n) => n.ssid));
      for (const n of list) if (busy.has(n.ssid)) n.connecting = true;
      os.setWifiNetworks(list);
      wake();
    },
    onWifiStatus(state, ssid) {
      os.wifiApplyStatus({ state, ssid });
      if (state === 'connected' || state === 'auth_failed') setTimeout(() => N.wifiScan(), 1200);
      wake();
    },
  });
}
