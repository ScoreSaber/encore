package com.scoresaber.encore;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanRecord;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;

@SuppressLint("MissingPermission")
final class QuestBluetooth {
    private static final UUID SERVICE = UUID.fromString("0000FEB8-0000-1000-8000-00805F9B34FB");
    private static final UUID CHARACTERISTIC = UUID.fromString("7A442881-509C-47FA-AC02-B06A37D9EB76");
    private static final String FALLBACK_NAME = "Meta Quest";

    private record Found(BluetoothDevice device, String name) {}

    private final Context context;
    private final Consumer<JSArray> onDevices;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, Found> found = new LinkedHashMap<>();
    private BluetoothLeScanner scanner;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic characteristic;
    private PluginCall connectCall;
    private PluginCall writeCall;
    private PluginCall readCall;
    private final Runnable connectDeadline = () -> failConnect("The headset did not answer over Bluetooth");

    QuestBluetooth(Context context, Consumer<JSArray> onDevices) {
        this.context = context;
        this.onDevices = onDevices;
    }

    void startScan(PluginCall call) {
        BluetoothManager manager = context.getSystemService(BluetoothManager.class);
        BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
        if (adapter == null) {
            call.reject("Bluetooth is unavailable", "unavailable");
            return;
        }
        BluetoothLeScanner next = adapter.isEnabled() ? adapter.getBluetoothLeScanner() : null;
        if (next == null) {
            call.reject("Bluetooth is off", "off");
            return;
        }
        stopScan();
        found.clear();
        emitDevices();
        ScanFilter filter = new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build();
        ScanSettings settings = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        next.startScan(List.of(filter), settings, scanCallback);
        scanner = next;
        call.resolve();
    }

    void stopScan() {
        if (scanner == null) return;
        try {
            scanner.stopScan(scanCallback);
        } catch (IllegalStateException ignored) {
        }
        scanner = null;
    }

    void connect(PluginCall call) {
        String id = call.getString("deviceId");
        Found target = id == null ? null : found.get(id);
        if (target == null) {
            call.reject("That headset is no longer nearby", "unavailable");
            return;
        }
        stopScan();
        disconnect();
        connectCall = call;
        main.postDelayed(connectDeadline, 20_000);
        gatt = target.device().connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
    }

    void write(PluginCall call) {
        if (gatt == null || characteristic == null || writeCall != null) {
            call.reject("The headset is not connected", "unavailable");
            return;
        }
        byte[] bytes = readBytes(call.getArray("data"));
        if (bytes == null) {
            call.reject("Bytes are required", "unavailable");
            return;
        }
        writeCall = call;
        boolean started;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            started = gatt.writeCharacteristic(characteristic, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothGatt.GATT_SUCCESS;
        } else {
            characteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
            characteristic.setValue(bytes);
            started = gatt.writeCharacteristic(characteristic);
        }
        if (!started) {
            writeCall = null;
            call.reject("The headset is busy", "unavailable");
        }
    }

    void read(PluginCall call) {
        if (gatt == null || characteristic == null || readCall != null) {
            call.reject("The headset is not connected", "unavailable");
            return;
        }
        readCall = call;
        if (!gatt.readCharacteristic(characteristic)) {
            readCall = null;
            call.reject("The headset is busy", "unavailable");
        }
    }

    void disconnect() {
        if (gatt == null) return;
        gatt.disconnect();
        reset("The headset disconnected");
    }

    private void failConnect(String message) {
        if (connectCall == null) return;
        if (gatt != null) gatt.disconnect();
        reset(message);
    }

    private void reset(String message) {
        main.removeCallbacks(connectDeadline);
        if (gatt != null) gatt.close();
        gatt = null;
        characteristic = null;
        for (PluginCall call : new PluginCall[] { connectCall, writeCall, readCall }) {
            if (call != null) call.reject(message, "unavailable");
        }
        connectCall = null;
        writeCall = null;
        readCall = null;
    }

    private void emitDevices() {
        JSArray devices = new JSArray();
        for (Map.Entry<String, Found> entry : found.entrySet()) {
            devices.put(new JSObject().put("deviceId", entry.getKey()).put("name", entry.getValue().name()));
        }
        onDevices.accept(devices);
    }

    private static byte[] readBytes(JSArray data) {
        if (data == null) return null;
        byte[] bytes = new byte[data.length()];
        for (int index = 0; index < bytes.length; index++) {
            int value = data.optInt(index, -1);
            if (value < 0 || value > 255) return null;
            bytes[index] = (byte) value;
        }
        return bytes;
    }

    private void resolveRead(byte[] value, int status) {
        PluginCall call = readCall;
        if (call == null) return;
        readCall = null;
        if (status != BluetoothGatt.GATT_SUCCESS) {
            call.reject("The headset refused the read (" + status + ")", "unavailable");
            return;
        }
        JSArray data = new JSArray();
        for (byte part : value == null ? new byte[0] : value) data.put(part & 0xff);
        call.resolve(new JSObject().put("data", data));
    }

    private final ScanCallback scanCallback = new ScanCallback() {
        @Override
        public void onScanResult(int callbackType, ScanResult result) {
            BluetoothDevice device = result.getDevice();
            String id = device.getAddress();
            if (found.containsKey(id)) return;
            ScanRecord record = result.getScanRecord();
            String name = record != null && record.getDeviceName() != null ? record.getDeviceName() : device.getName();
            found.put(id, new Found(device, name == null ? FALLBACK_NAME : name));
            emitDevices();
        }

        @Override
        public void onScanFailed(int errorCode) {
            scanner = null;
        }
    };

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @Override
        public void onConnectionStateChange(BluetoothGatt changed, int status, int newState) {
            main.post(() -> {
                if (changed != gatt) return;
                if (status == BluetoothGatt.GATT_SUCCESS && newState == BluetoothProfile.STATE_CONNECTED) {
                    if (!changed.requestMtu(517)) changed.discoverServices();
                } else if (connectCall != null) {
                    failConnect("The headset refused the Bluetooth connection");
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    reset("The headset disconnected");
                }
            });
        }

        @Override
        public void onMtuChanged(BluetoothGatt changed, int mtu, int status) {
            main.post(() -> {
                if (changed == gatt && connectCall != null) changed.discoverServices();
            });
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt changed, int status) {
            main.post(() -> {
                if (changed != gatt || connectCall == null) return;
                BluetoothGattService service = changed.getService(SERVICE);
                if (service == null) {
                    failConnect("The headset has no setup service");
                    return;
                }
                BluetoothGattCharacteristic match = service.getCharacteristic(CHARACTERISTIC);
                if (match == null) {
                    failConnect("The headset has no setup characteristic");
                    return;
                }
                main.removeCallbacks(connectDeadline);
                characteristic = match;
                Found target = found.get(changed.getDevice().getAddress());
                connectCall.resolve(new JSObject().put("name", target == null ? FALLBACK_NAME : target.name()));
                connectCall = null;
            });
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt changed, BluetoothGattCharacteristic written, int status) {
            main.post(() -> {
                if (changed != gatt || writeCall == null) return;
                PluginCall call = writeCall;
                writeCall = null;
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    call.resolve();
                } else {
                    call.reject("The headset refused the write (" + status + ")", "unavailable");
                }
            });
        }

        @Override
        public void onCharacteristicRead(BluetoothGatt changed, BluetoothGattCharacteristic read, byte[] value, int status) {
            main.post(() -> {
                if (changed == gatt) resolveRead(value, status);
            });
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicRead(BluetoothGatt changed, BluetoothGattCharacteristic read, int status) {
            byte[] value = read.getValue();
            main.post(() -> {
                if (changed == gatt) resolveRead(value, status);
            });
        }
    };
}
