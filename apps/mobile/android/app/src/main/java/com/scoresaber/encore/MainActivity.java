package com.scoresaber.encore;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(EncoreDevicePlugin.class);
        super.onCreate(savedInstanceState);
        EncoreDevicePlugin.handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        EncoreDevicePlugin.handleIncomingIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        WirelessDebugging.restore(this);
    }
}
