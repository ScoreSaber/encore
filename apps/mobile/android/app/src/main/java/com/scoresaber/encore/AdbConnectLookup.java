package com.scoresaber.encore;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.net.InetAddress;
import java.util.ArrayDeque;
import java.util.List;
import java.util.function.BiConsumer;

final class AdbConnectLookup {
    private final NsdManager nsd;
    private final String host;
    private final BiConsumer<AdbConnectLookup, Integer> finish;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ArrayDeque<NsdServiceInfo> pending = new ArrayDeque<>();
    private boolean resolving = false;
    private boolean settled = false;

    AdbConnectLookup(Context context, String host, BiConsumer<AdbConnectLookup, Integer> finish) {
        this.nsd = context.getSystemService(NsdManager.class);
        this.host = host;
        this.finish = finish;
    }

    void start() {
        nsd.discoverServices("_adb-tls-connect._tcp", NsdManager.PROTOCOL_DNS_SD, discovery);
        main.postDelayed(() -> settle(null), 5_000);
    }

    @SuppressWarnings("deprecation")
    private void resolveNext() {
        NsdServiceInfo next = settled || resolving ? null : pending.poll();
        if (next == null) return;
        resolving = true;
        nsd.resolveService(next, new NsdManager.ResolveListener() {
            @Override
            public void onResolveFailed(NsdServiceInfo info, int errorCode) {
                main.post(() -> {
                    resolving = false;
                    resolveNext();
                });
            }

            @Override
            public void onServiceResolved(NsdServiceInfo info) {
                main.post(() -> {
                    resolving = false;
                    if (info.getPort() > 0 && advertisesHost(info)) {
                        settle(info.getPort());
                    } else {
                        resolveNext();
                    }
                });
            }
        });
    }

    @SuppressWarnings("deprecation")
    private boolean advertisesHost(NsdServiceInfo info) {
        List<InetAddress> addresses = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
            ? info.getHostAddresses()
            : info.getHost() == null ? List.of() : List.of(info.getHost());
        for (InetAddress address : addresses) {
            String numeric = address.getHostAddress();
            if (numeric != null && numeric.replaceFirst("%.*$", "").equals(host)) return true;
        }
        return false;
    }

    private void settle(Integer port) {
        if (settled) return;
        settled = true;
        try {
            nsd.stopServiceDiscovery(discovery);
        } catch (IllegalArgumentException ignored) {
        }
        finish.accept(this, port);
    }

    private final NsdManager.DiscoveryListener discovery = new NsdManager.DiscoveryListener() {
        @Override
        public void onStartDiscoveryFailed(String serviceType, int errorCode) {
            main.post(() -> settle(null));
        }

        @Override
        public void onStopDiscoveryFailed(String serviceType, int errorCode) {}

        @Override
        public void onDiscoveryStarted(String serviceType) {}

        @Override
        public void onDiscoveryStopped(String serviceType) {}

        @Override
        public void onServiceFound(NsdServiceInfo info) {
            main.post(() -> {
                pending.add(info);
                resolveNext();
            });
        }

        @Override
        public void onServiceLost(NsdServiceInfo info) {}
    };
}
